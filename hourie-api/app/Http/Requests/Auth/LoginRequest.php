<?php

namespace App\Http\Requests\Auth;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class LoginRequest extends FormRequest
{
    /** A hash of a random password nobody knows, checked when the account doesn't exist. */
    private const DUMMY_HASH = '$2y$12$yY5iMh7Dx7SekZ8axY3GvuQTdSbOs1/WOzV1yKdSz/ausZVtP/WOq';

    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'login' => ['required', 'string', 'max:255'],
            'password' => ['required', 'string', 'max:255'],
            'remember' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * Attempt to authenticate the request credentials.
     *
     * @throws ValidationException
     */
    public function authenticate(): void
    {
        $login = $this->string('login')->toString();
        $loginField = str_contains($login, '@') ? 'email' : 'username';
        $authenticated = Auth::guard('web')->attempt(
            [$loginField => $login, 'is_active' => true, 'password' => $this->string('password')->toString()],
            $this->boolean('remember'),
        );

        if (! $authenticated) {
            // Unknown accounts skip the password hash; hash anyway so the answer
            // takes as long as for a real account and gives no hint which exist.
            Hash::check($this->string('password')->toString(), self::DUMMY_HASH);

            throw ValidationException::withMessages([
                'login' => [__('auth.failed')],
            ]);
        }
    }

    protected function prepareForValidation(): void
    {
        $login = $this->string('login')->trim()->toString();

        $this->merge([
            'login' => Str::lower($login !== '' ? $login : $this->string('email')->trim()->toString()),
        ]);
    }
}
