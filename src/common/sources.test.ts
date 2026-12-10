/*
 * Copyright (c) 2026 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import { validateSourceName } from './sources';

describe('validateSourceName', () => {
    it.each(['official', 'my-source', 'my_source', 'source.v2', 'foo..bar'])(
        'accepts "%s"',
        name => {
            expect(validateSourceName(name)).toBeUndefined();
        },
    );

    it.each([
        '',
        '.',
        '..',
        'a/b',
        '/abs',
        'a\\b',
        '..\\x',
        'C:',
        'a\0b',
        '%2e%2e',
    ])('rejects %j', name => {
        expect(validateSourceName(name)).toBeDefined();
    });
});
