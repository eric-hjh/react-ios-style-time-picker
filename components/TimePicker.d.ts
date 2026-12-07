import { ReactElement } from '../../node_modules/react';
import { LOCALE_MAP } from './TimePickerSource';
/** A time of day. `hour` is always 0-23 regardless of `hourFormat`. */
export type TimePickerValue = {
    hour: number;
    minute: number;
};
export type TimePickerLocale = keyof typeof LOCALE_MAP;
export type TimePickerProps = {
    /**
     * Called (debounced) with the selected time after the user moves a wheel.
     * `hour` is 0-23 in both formats. In uncontrolled mode it is also called
     * once after mount with the initial time, as in previous versions.
     * It is never called as a result of a `value` prop change.
     */
    onChange: (hour: number, minute: number) => void;
    /**
     * Controlled time. When this changes the wheels move to it without
     * recreating the picker and without calling `onChange`.
     */
    value?: TimePickerValue;
    /** Initial time for uncontrolled usage. Ignored when `value` is set. */
    defaultValue?: TimePickerValue;
    /**
     * @deprecated Use `defaultValue` (uncontrolled) or `value` (controlled).
     * Kept as an alias of `defaultValue` for backward compatibility.
     */
    initTime?: Date;
    infinite?: boolean;
    className?: string;
    hourFormat?: '12' | '24';
    /** AM/PM labels. Changing it updates the labels in place. */
    locale?: TimePickerLocale;
};
declare const TimePicker: ({ onChange, value, defaultValue, initTime, infinite, className: _className, hourFormat, locale, }: TimePickerProps) => ReactElement;
export default TimePicker;
