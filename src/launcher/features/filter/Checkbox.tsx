/*
 * Copyright (c) 2026 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import React from 'react';
import { classNames } from '@nordicsemiconductor/pc-nrfconnect-shared';

type CheckboxSize = 'sm' | 'lg';

type PickedCheckboxProps =
    | 'className'
    | 'id'
    | 'onChange'
    | 'disabled'
    | 'checked';

interface CheckboxProps
    extends Pick<React.ComponentPropsWithRef<'input'>, PickedCheckboxProps> {
    size?: CheckboxSize;
}

const Checkbox: React.FC<CheckboxProps> = ({
    size = 'sm',
    className,
    ...attrs
}) => (
    <input
        type="checkbox"
        className={`${classNames(
            'tw-preflight checked:tw-accent-nordicBlue-700',
            size === 'sm' && 'tw-h-3 tw-w-3',
            size === 'lg' && 'tw-h-4 tw-w-4',
            className,
        )}`}
        {...attrs}
    />
);

export default Checkbox;
