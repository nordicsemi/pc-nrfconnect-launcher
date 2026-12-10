/*
 * Copyright (c) 2026 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import { allStandardSourceNames, validateSourceName } from './sources';

describe('validateSourceName', () => {
    it.each(['a-name', 'a_name', 'source.v2', 'a..source'])(
        'accepts "%s"',
        name => {
            const validation = validateSourceName(name);
            expect(validation.invalidReason).toBeFalsy();
            expect(validation.clampedName).toEqual(name);
            expect(validation.originalName).toEqual(name);
        },
    );

    it.each(['a/b', '/abs', 'a\\b', '..\\x', '../x', 'C:x', 'a\0b', '%2e%2e'])(
        'rejects %j',
        name => {
            const validation = validateSourceName(name);
            expect(validation.invalidReason).toBeTruthy();
            expect(validation.clampedName).not.toMatch(/[/\\:%\0]/);
            expect(validation.clampedName).toMatch(/_clamped$/);
            expect(validation.originalName).toEqual(name);
        },
    );

    it.each(['', '.', '..'].concat(allStandardSourceNames))(
        'rejects %j',
        name => {
            const validation = validateSourceName(name);
            expect(validation.invalidReason).toBeTruthy();
            expect(validation.clampedName).toMatch(/^invalid-source-.*/);
            expect(validation.originalName).toEqual(name);
        },
    );
});
