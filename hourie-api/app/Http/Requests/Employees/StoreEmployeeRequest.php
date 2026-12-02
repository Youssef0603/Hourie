<?php

namespace App\Http\Requests\Employees;

use App\Enums\UserRole;
use App\Support\PhoneNumber;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

class StoreEmployeeRequest extends FormRequest
{
    public function authorize(): bool
    {
        $role = $this->user()?->role;

        if ($role === null || ! $role->canManageUsers()) {
            return false;
        }

        return ! $this->boolean('create_account')
            || $role->canManageManagerAccounts()
            || $this->input('role') !== UserRole::Manager->value;
    }

    /** @return array<string, ValidationRule|array<mixed>|string> */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'job_title' => ['sometimes', 'required', 'string', Rule::exists('catalog_options', 'code')->where(fn ($query) => $query->where('group', 'employee_job_title')->where('is_active', true))],
            'phone_number' => ['nullable', 'string', 'regex:/^\+\d{7,15}$/'],
            'passport_number' => ['nullable', 'string', 'max:100', 'unique:employees,passport_number'],
            'employment_date' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'birth_date' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'project_id' => ['nullable', 'integer', Rule::exists('projects', 'id')->where('is_active', true)],
            'company_location_id' => ['nullable', 'integer', Rule::prohibitedIf(fn () => $this->filled('project_id') || filled($this->input('sites'))), Rule::exists('locations', 'id')->where(fn ($query) => $query->whereNull('project_id')->where('location_type', 'company_location')->where('is_active', true))],
            'project_role' => ['nullable', 'required_with:project_id', 'string', 'max:255'],
            'assignment_started_on' => ['nullable', 'date_format:Y-m-d'],
            'assignment_ended_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:assignment_started_on'],
            // Every site the person works on now; replaces the single project_id fields.
            'sites' => ['sometimes', 'array', 'max:20'],
            'sites.*.project_id' => ['required', 'integer', 'distinct', Rule::exists('projects', 'id')->where('is_active', true)],
            'sites.*.project_role' => ['required', 'string', 'max:255'],
            'sites.*.started_on' => ['nullable', 'date_format:Y-m-d'],
            'create_account' => ['required', 'boolean'],
            'email' => ['nullable', 'string', 'email', 'max:255', 'unique:users,email'],
            'role' => [Rule::requiredIf($this->boolean('create_account')), 'nullable', Rule::enum(UserRole::class)->except(UserRole::GeneratorManager)],
            'password' => [Rule::requiredIf($this->boolean('create_account')), 'nullable', 'string', 'max:255', Password::min(12), 'confirmed'],
        ];
    }

    protected function prepareForValidation(): void
    {
        $this->merge([
            'create_account' => $this->has('create_account') ? $this->boolean('create_account') : true,
            'email' => Str::lower($this->string('email')->trim()->toString()) ?: null,
            'phone_number' => PhoneNumber::normalize($this->input('phone_number')),
            'passport_number' => Str::upper($this->string('passport_number')->trim()->toString()) ?: null,
        ]);
    }
}
