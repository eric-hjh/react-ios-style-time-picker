import { default as easing } from './utils/easing';
type IosStylePickerVariant = 'infinite' | 'normal';
export interface IosStylePickerSourceItem {
    value: number;
    text: string;
}
export interface IosStylePickerOptions {
    variant?: IosStylePickerVariant;
    source: IosStylePickerSourceItem[];
    onChange?: (selected: IosStylePickerSourceItem) => void;
    onSelect?: (selected: IosStylePickerSourceItem) => void;
    count?: number;
    sensitivity?: number;
    value?: number;
    currentData?: number;
}
declare class IosStylePicker {
    private variant;
    private source;
    private selected;
    private currentData;
    private onChange?;
    private onSelect?;
    private sensitivity;
    private wheelCount;
    private exceedA;
    private maxOverscroll;
    private snapBackDirection;
    private snapBackReleaseTimer;
    private recentWheelDeltas;
    private lastWheelTime;
    private lastWheelSign;
    private moveT;
    private moving;
    private dragging;
    private targetElement;
    private html;
    private events;
    private wheelEndTimer;
    private itemHeight;
    private itemAngle;
    private radius;
    private scroll;
    private touchData;
    constructor(targetElement: HTMLElement, options: IosStylePickerOptions);
    private _createEventListener;
    private _createEndListener;
    private _createMoveListener;
    private _isWithinViewport;
    private _createWheelListener;
    /**
     * evt.deltaY in pixels. Most browsers already report pixels, but Firefox
     * reports a mouse wheel in lines (deltaMode 1, about 3 per notch), which
     * read as pixels barely moved the wheel at all. A line is taken as one
     * item and a page as the picker's height.
     */
    private _wheelDeltaPx;
    private _wheel;
    /**
     * Guesses whether this wheel tick belongs to a trackpad's momentum tail
     * rather than to a finger still on the trackpad. Browsers don't expose
     * that, but the tail is easy to spot: same-direction deltas that only
     * ever shrink, tick after tick, while a finger's deltas wobble or hold
     * steady. Any pause or change of direction starts a new gesture.
     */
    private _isWheelMomentum;
    private _overscrollDirection;
    /** (Re)starts the countdown that releases snapBackDirection once the wheel goes quiet. */
    private _holdSnapBackDirection;
    private _clearSnapBackDirection;
    private _snapAfterWheel;
    private _touchstart;
    private _touchmove;
    /**
     * Damps `value` once it passes either end of a non-infinite source,
     * asymptotically approaching `maxOverscroll` past the boundary instead of
     * growing without limit (previously a flat 0.3x of however far past the
     * end the input went). Keeps the eventual snap-back animation short and
     * roughly constant regardless of how hard the wheel was dragged/scrolled.
     */
    private _rubberBand;
    /** Inverse of _rubberBand (with the default cap): damped position → raw input. */
    private _unRubberBand;
    private _getInitV;
    private _touchend;
    private _create;
    private _moveTo;
    _animateMoveByInitV(initV: number): Promise<void>;
    _animateToScroll(initScroll: number, finalScroll: number, t: number, easingName?: keyof typeof easing): Promise<void> | undefined;
    private _stop;
    private _selectByScroll;
    selectByCurrentHour(currentHour: number): void;
    select(value: number): void;
    /**
     * Updates item labels in place, keeping the current selection and scroll.
     * `source` must contain the same values in the same order as the original.
     */
    updateSourceText(source: IosStylePickerSourceItem[]): void;
    updateAmPm(value: number): Promise<void>;
    destroy(): void;
}
export default IosStylePicker;
