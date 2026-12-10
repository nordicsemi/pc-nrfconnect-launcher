/*
 * Copyright (c) 2025 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import type { UrlString } from '@nordicsemiconductor/pc-nrfconnect-shared/ipc/MetaFiles';
import {
    LOCAL,
    OFFICIAL,
    type SourceName,
} from '@nordicsemiconductor/pc-nrfconnect-shared/ipc/sources';

import { asShortNordicArtifactoryUrl } from './artifactoryUrl';

export { LOCAL, OFFICIAL, type SourceName };

export const allStandardSourceNames: SourceName[] = [OFFICIAL, LOCAL];

export type SourceUrl = UrlString;

export type validatedSource = {
    originalName: string;
    clampedName: string;
    invalidReason: string | null;
    isStandard: boolean;
};

export const validateSourceName = (name: string): validatedSource => {
    let invalidReason: string | null = null;
    let clampedName: string | undefined;
    let isStandard: boolean = false;

    if (name.length === 0) {
        invalidReason = 'Empty name';
        clampedName = `invalid-source-empty-${Math.random().toString(36).slice(2, 9)}`;
    } else if (name === '.' || name === '..') {
        invalidReason = 'Is a relative path segment';
        clampedName = `invalid-source-path-${Math.random().toString(36).slice(2, 9)}`;
    } else if (allStandardSourceNames.includes(name)) {
        invalidReason = 'Uses standard source name: '.concat(name);
        isStandard = true;
        clampedName = `invalid-source-standard-${Math.random().toString(36).slice(2, 9)}`;
    } else {
        const contains: string[] = [];
        if (name.includes('\0')) contains.push('null byte');
        if (name.includes('\\')) contains.push('path separator "\\"');
        if (name.includes('/')) contains.push('path separator "/"');
        if (name.includes(':')) contains.push('drive separator ":"');
        if (/%(?:25)?(?:2e|2f|5c|00)/i.test(name))
            contains.push('encoded path characters');

        if (contains.length > 0) {
            invalidReason = 'Contains: '.concat(contains.join(', '));
            clampedName = [...name]
                .filter(c => (/[/\\:%\0]/.test(c) ? '' : c))
                .join('')
                .concat('_clamped');
        }
    }

    clampedName = clampedName ?? name;

    return { originalName: name, clampedName, invalidReason, isStandard };
};

export type Source = { name: SourceName; url: SourceUrl };

export type SourceWithError = { source: Source; reason?: string };

const deprecatedSources = [
    'toolchain-manager',
    '3.8-release-test',
    'neutrino-external',
    'neutrino-internal',
    'crasher',
    'internal',
    'experimental',
];

const deprecatedSourceURLs = deprecatedSources.map(
    name =>
        `https://files.nordicsemi.com/artifactory/swtools/internal/ncd/apps/${name}/source.json`,
);

export const isDeprecatedSource = (source: Source) =>
    deprecatedSourceURLs.includes(asShortNordicArtifactoryUrl(source.url));
