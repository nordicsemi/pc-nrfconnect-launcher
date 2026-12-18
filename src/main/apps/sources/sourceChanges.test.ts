/*
 * Copyright (c) 2026 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import { allStandardSourceNames } from '../../../common/sources';
import { validateSourceName } from './sourceChanges';

describe('validateSourceName', () => {
    it.each(['a-name', 'a_name', 'source.v2', 'a..source', 'a source'])(
        'accepts "%s"',
        name => {
            const validation = validateSourceName(name);
            expect(validation.invalidReason).toBeFalsy();
            expect(validation.isStandard).toBeFalsy();
        },
    );

    it.each(allStandardSourceNames)('rejects "%s"', name => {
        const validation = validateSourceName(name);
        expect(validation.invalidReason).toBeTruthy();
        expect(validation.isStandard).toBeTruthy();
    });

    it.each(['a/b', '/abs', 'a\\b', '.x', 'C:x', 'a\0b', '%2e', '', 'a/../b/'])(
        'rejects %j',
        name => {
            const validation = validateSourceName(name);
            expect(validation.invalidReason).toBeTruthy();
            expect(validation.isStandard).toBeFalsy();
        },
    );

    test('Empty input rejects', () => {
        const validation = validateSourceName();
        expect(validation.invalidReason).toBeTruthy();
        expect(validation.isStandard).toBeFalsy();
    });
});
