type IosStylePickerHtmlOptions = {
    container: HTMLElement;
    isInfinite: boolean;
    wheelCount: number;
    source: {
        text: string;
    }[];
    itemAngle: number;
    itemHeight: number;
    radius: number;
};
declare class IosStylePickerHtml {
    private _container;
    private _optionList;
    /** option item elements, ordered by their (contiguous) data-index */
    private _optionItems;
    /** data-index of `_optionItems[0]` (negative in infinite mode) */
    private _firstItemIndex;
    /**
     * Inclusive range of item indices that are currently visible.
     * `null` until the first `scroll()` call, which writes every item once
     * (identical to the original implementation's initial pass).
     */
    private _visibleRange;
    private _highlightList;
    private _highlightItems;
    private _source;
    private _isInfinite;
    private wheelCount;
    private itemAngle;
    private itemHeight;
    private radius;
    constructor({ container, source, isInfinite, wheelCount, itemAngle, itemHeight, radius, }: IosStylePickerHtmlOptions);
    /**
     * Replaces the rendered labels in place (e.g. AM/PM after a locale change)
     * without touching layout, scroll position or visibility.
     * `source` must have the same length as the source used at render time.
     */
    updateText(source: {
        text: string;
    }[]): void;
    _getOptionItems(): string;
    _getHighlightItems(): string;
    scroll(scrollCount: number): void;
    private _readIndex;
    /** Same rule as the original implementation. */
    private _isVisible;
    /**
     * Inclusive [from, to] range of item indices satisfying `_isVisible`,
     * clamped to the rendered items. Visible indices always form one
     * contiguous run because the rule is `|index - scrollCount| <= wheelCount / 4`.
     * The estimate is corrected with the exact predicate so floating point
     * rounding can never make the result differ from a full scan.
     */
    private _getVisibleRange;
    private _setVisibility;
    private _updateVisibility;
    addEventListener(eventName: 'touchstart' | 'touchmove' | 'touchend' | 'wheel', listener: (evt: TouchEvent & WheelEvent) => void): void;
    removeEventListener(eventName: 'touchstart' | 'touchmove' | 'touchend' | 'wheel', listener: (evt: TouchEvent & WheelEvent) => void): void;
    equalOrContains(target: EventTarget | null): boolean;
    clear(): void;
    get container(): HTMLElement;
}
export default IosStylePickerHtml;
