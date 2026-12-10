/*
 * Copyright (c) 2026 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import { OFFICIAL, validateSourceName } from './sources';

describe('validateSourceName', () => {
    it.each(['a-name', 'a_name', 'source.v2', 'a..source'])(
        'accepts "%s"',
        name => {
            const validation = validateSourceName(name);
            expect(validation.invalidReason).toBeFalsy();
        },
    );

    it.each(['a/b', '/abs', 'a\\b', '.x', 'C:x', 'a\0b', '%2e', '', OFFICIAL])(
        'rejects %j',
        name => {
            const validation = validateSourceName(name);
            expect(validation.invalidReason).toBeTruthy();
        },
    );
});
