<?php

use Tests\TestCase;

uses(TestCase::class);

it('has a message in French and Arabic for every validation rule the app uses', function (string $locale) {
    $rules = [
        'after', 'after_or_equal', 'array', 'before_or_equal', 'boolean', 'confirmed', 'current_password', 'date',
        'date_format', 'different', 'distinct', 'email', 'exists', 'extensions', 'file', 'gt', 'gte', 'image', 'in',
        'integer', 'lte', 'max', 'mimes', 'min', 'numeric', 'prohibited', 'regex', 'required', 'required_if',
        'required_with', 'required_without', 'size', 'string', 'unique', 'url',
    ];

    $missing = array_values(array_filter($rules, fn (string $rule) => ! trans()->hasForLocale("validation.{$rule}", $locale)));

    expect($missing)->toBe([]);
})->with(['fr', 'ar']);
