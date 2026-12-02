<?php

namespace App\Http\Requests\Employees;

use App\Enums\UserRole;
use App\Models\Employee;
use App\Support\PhoneNumber;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

class UpdateEmployeeRequest extends FormRequest
{
    public function authorize(): bool
    {
        $role = $this->user()?->role;
        /** @var Employee|null $employee */
        $employee = $this->route('employee');

        if ($role === null || ! $role->canManageUsers()) {
            return false;
        }

        if ($role->canManageManagerAccounts()) {
            return true;
        }

        return $employee?->user?->role !== UserRole::Manager
            && $this->input('role') !== UserRole::Manager->value;
    }

    /** @return array<string, ValidationRule|array<mixed>|string> */
    public function rules(): array
    {
        $currentSiteIds = $this->route('employee') instanceof Employee
            ? $this->route('employee')->currentProjectAssignments()->pluck('project_id')->all()
            : [];
        /** @var Employee|null $employee */
        $employee = $this->route('employee');
        $hasAccess = $this->boolean('has_access', true);
        $hasAccount = $employee?->user_id !== null && $hasAccess;
        $isSelf = $employee?->user_id !== null && $employee->user_id === $this->user()?->id;

        return [
            'name' => ['required', 'string', 'max:255'],
            'job_title' => ['sometimes', 'required', 'string', Rule::exists('catalog_options', 'code')->where(fn ($query) => $query->where('group', 'employee_job_title')->where('is_active', true))],
            'phone_number' => ['nullable', 'string', 'regex:/^\+\d{7,15}$/'],
            'passport_number' => [
                'nullable',
                'string',
                'max:100',
                Rule::unique('employees', 'passport_number')->ignore($employee?->id),
            ],
            'employment_date' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'birth_date' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'project_id' => ['sometimes', 'nullable', 'integer', Rule::exists('projects', 'id')->where('is_active', true)],
            'company_location_id' => ['sometimes', 'nullable', 'integer', Rule::prohibitedIf(fn () => $this->filled('project_id') || filled($this->input('sites'))), Rule::exists('locations', 'id')->where(fn ($query) => $query->whereNull('project_id')->where('location_type', 'company_location')->where('is_active', true))],
            'project_role' => ['nullable', 'required_with:project_id', 'string', 'max:255'],
            'assignment_started_on' => ['nullable', 'date_format:Y-m-d'],
            'assignment_ended_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:assignment_started_on'],
            // Every site the person works on now; replaces the single project_id fields.
            'sites' => ['sometimes', 'array', 'max:20'],
            'sites.*.project_id' => ['required', 'integer', 'distinct', Rule::exists('projects', 'id')->where(fn ($query) => $query->where(
                // A site that was closed since stays valid for the people already on it.
                fn ($site) => $site->where('is_active', true)->orWhereIn('id', $currentSiteIds),
            ))],
            'sites.*.project_role' => ['required', 'string', 'max:255'],
            'sites.*.started_on' => ['nullable', 'date_format:Y-m-d'],

            'has_access' => ['sometimes', 'boolean', Rule::when($isSelf, ['accepted'])],
            'username' => [
                'nullable',
                'string',
                'min:3',
                'max:50',
                'regex:/^[a-z0-9._-]+$/',
                Rule::unique('users', 'username')->ignore($employee?->user_id),
            ],
            'email' => [
                'nullable',
                'string',
                'email',
                'max:255',
                Rule::unique('users', 'email')->ignore($employee?->user_id),
            ],
            'role' => [$hasAccount ? 'required' : ($hasAccess ? 'required_with:password' : 'nullable'), Rule::enum(UserRole::class)->except(UserRole::GeneratorManager)],
            'password' => [
                // A new account (switch turned on for someone without one) needs a password.
                Rule::requiredIf($employee?->user_id === null && (($this->has('has_access') && $hasAccess) || $this->filled('username'))),
                'nullable',
                'string',
                'max:255',
                Password::min(12),
                'confirmed',
            ],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['has_access.accepted' => __('users.cannot_disable_self')];
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('username')) {
            $this->merge([
                'username' => Str::lower($this->string('username')->trim()->toString()) ?: null,
            ]);
        }

        if ($this->has('email')) {
            $this->merge([
                'email' => Str::lower($this->string('email')->trim()->toString()) ?: null,
            ]);
        }

        if ($this->has('phone_number')) {
            $this->merge([
                'phone_number' => PhoneNumber::normalize($this->input('phone_number')),
            ]);
        }

        if ($this->has('passport_number')) {
            $this->merge([
                'passport_number' => Str::upper($this->string('passport_number')->trim()->toString()) ?: null,
            ]);
        }
    }
}
