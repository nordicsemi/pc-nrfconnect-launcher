/*
 * Copyright (c) 2026 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import { NetError } from '../net';

export class InstallDownloadableAppError extends Error {
    constructor(shortMessage: string, cause: unknown) {
        super(shortMessage, { cause });
        this.name = 'InstallDownloadableAppError';
    }
}

const shortMessageForNetError = (error: NetError) => {
    switch (error.phase) {
        case 'initializing-network':
            return "Failed to connect to Nordic Semiconductor's server.";
        case 'connecting':
            return 'Failed to connect to the server hosting the app.';
        case 'http-status':
            return 'The server did not provide the app.';
        case 'reading-response':
            return 'The download of the app was interrupted.';
        case 'writing-file':
            return 'Failed to save the downloaded app.';
    }
};

export const handleDownloadError = (error: unknown) => {
    throw error instanceof InstallDownloadableAppError
        ? error
        : new InstallDownloadableAppError(
              error instanceof NetError
                  ? shortMessageForNetError(error)
                  : 'Failed to download the app.',
              error,
          );
};

export const handleSandboxError = (error: unknown) => {
    throw new InstallDownloadableAppError(
        'Failed to create nRF Util sandbox.',
        error,
    );
};
