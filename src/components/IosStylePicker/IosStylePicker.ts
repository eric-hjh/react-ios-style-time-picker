import easing from './utils/easing';
import normalize from './utils/normalize';
import IosStylePickerHtml from './IosStylePickerHtml';

type IosStylePickerVariant = 'infinite' | 'normal';
export interface IosStylePickerSourceItem {
  value: number;
  text: string;
}

interface IosStylePickerTouchData {
  startY: number;
  yArr: [number, number][];
  touchScroll: number;
}
type IosStylePickerUserEvent = MouseEvent | TouchEvent;

// How long the wheel must go quiet before a wheel gesture counts as over.
// A trackpad's momentum tail sends a wheel event roughly every frame
// (~16ms) until it dies out, so a gap this long means it has really ended.
const WHEEL_GESTURE_GAP_MS = 150;

// A wheel tick is taken for a trackpad's momentum tail (rather than a finger
// still on the trackpad) once the last MOMENTUM_TICKS same-direction deltas
// have only shrunk, by at least 1 - MOMENTUM_DECAY overall. See
// _isWheelMomentum.
const MOMENTUM_TICKS = 4;
const MOMENTUM_DECAY = 0.9;

// How far (in items) momentum arriving at an end may bump past it, versus
// maxOverscroll for a finger deliberately pushing on past the end.
const MOMENTUM_MAX_OVERSCROLL = 0.3;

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

class IosStylePicker {
  private variant: IosStylePickerVariant;
  private source: IosStylePickerSourceItem[];
  private selected: { value: number; text: string };
  private currentData: number;

  private onChange?: (selected: IosStylePickerSourceItem) => void;
  private onSelect?: (selected: IosStylePickerSourceItem) => void;

  private sensitivity: number;
  private wheelCount: number;
  private exceedA: number;
  private maxOverscroll: number;
  // Set to which boundary a wheel overscroll snapped back from, or 'none'.
  // While set, a further wheel tick that would only push deeper past that
  // same boundary is ignored instead of re-extending the overscroll: a
  // trackpad's own momentum/inertia keeps sending decaying wheel events for
  // a second or more after the user's finger actually lifts, all in the
  // same direction, and the engine has no way to tell that tail apart from
  // real input. Once it has started snapping back it commits to that
  // instead of being continually dragged out again, so the return still
  // finishes on its own short, bounded schedule (see _snapAfterWheel)
  // regardless of how long the real momentum keeps going.
  //
  // It stays set until the wheel goes quiet for WHEEL_GESTURE_GAP_MS (see
  // snapBackReleaseTimer), not merely until the snap-back animation ends:
  // that animation only takes ~0.35s, and releasing it there let the rest
  // of the momentum tail push past the boundary again and again in ever
  // smaller twitches, which read as the wheel stuttering at the end.
  // A tick in the other direction, a drag or a programmatic select() clears
  // it immediately.
  private snapBackDirection: 'none' | 'low' | 'high';
  private snapBackReleaseTimer: number | undefined;
  // Recent wheel ticks of the current gesture, for _isWheelMomentum.
  private recentWheelDeltas: number[];
  private lastWheelTime: number;
  private lastWheelSign: number;
  private moveT: number;
  private moving: boolean;
  // True only between _touchstart and _touchend, i.e. while this picker
  // itself has an active drag. Gates the document-wide mouseup listener,
  // which (unlike touchstart) cannot be gated by `evt.target`: it needs to
  // fire wherever the release happens, but without this it would also fire
  // for a mouseup anywhere on the page that never dragged this picker.
  private dragging: boolean;

  private targetElement: HTMLElement;
  private html: IosStylePickerHtml | undefined;

  private events: {
    touchstart: (evt: IosStylePickerUserEvent) => void;
    touchmove: (evt: IosStylePickerUserEvent) => void;
    touchend: (evt: IosStylePickerUserEvent) => void;
    mouseup: (evt: IosStylePickerUserEvent) => void;
    wheel: (evt: WheelEvent) => void;
  };

  private wheelEndTimer: number | undefined;

  private itemHeight: number;
  private itemAngle: number;
  private radius: number;
  private scroll: number;

  private touchData: IosStylePickerTouchData = {
    startY: 0,
    yArr: [],
    touchScroll: 0,
  };

  constructor(targetElement: HTMLElement, options: IosStylePickerOptions) {
    this.variant = options.variant ?? 'infinite';
    this.source = options.source;
    this.currentData =
      typeof options.currentData === 'number' ? options.currentData - 1 : 0;

    this.selected = this.source[this.currentData];

    this.onChange = options.onChange;
    this.onSelect = options.onSelect;

    const count = options.count ?? 20;
    this.wheelCount = count - (count % 4); // 4의 배수여야 함
    this.sensitivity = options.sensitivity ?? 8;

    // Cap on how far a non-infinite wheel can rubber-band past either end,
    // in item units. Past-boundary input used to be damped by a flat 0.3x
    // with no limit, so a long drag/scroll could leave `scroll` arbitrarily
    // far out; since the snap-back animation's duration grows with that
    // distance (see _snapAfterWheel/_animateMoveByInitV), it could take a
    // very long time to spring back. Clamping the overscroll bounds that.
    this.maxOverscroll = 1;

    this.exceedA = 10;
    this.snapBackDirection = 'none';
    this.recentWheelDeltas = [];
    this.lastWheelTime = 0;
    this.lastWheelSign = 0;
    this.moveT = 0;
    this.moving = false;
    this.dragging = false;

    this.targetElement = targetElement;
    if (!this.targetElement) {
      throw new Error(`targetElement does not exists.`);
    }

    this.itemHeight = (this.targetElement.offsetHeight * 3) / count;
    this.itemAngle = 360 / count; // 아이템 간 각도 차이
    this.radius = this.itemHeight / Math.tan((this.itemAngle * Math.PI) / 180); // 반지름

    this.scroll = 0;
    this._create(this.source);

    this.events = {
      touchstart: this._createEventListener('touchstart'),
      touchmove: this._createMoveListener(),
      touchend: this._createEventListener('touchend'),
      mouseup: this._createEndListener(),
      wheel: this._createWheelListener(),
    };

    this.html?.addEventListener('touchstart', this.events.touchstart);
    document.addEventListener('mousedown', this.events.touchstart);
    this.html?.addEventListener('touchend', this.events.touchend);
    document.addEventListener('mouseup', this.events.mouseup);
    this.html?.addEventListener('wheel', this.events.wheel);

    if (this.source.length) {
      this.select(this.selected.value);
    }
  }

  private _createEventListener(eventName: 'touchstart' | 'touchend') {
    return (evt: IosStylePickerUserEvent) => {
      if (!this.html?.equalOrContains(evt.target)) {
        return;
      }
      if (this.source.length === 0) {
        return;
      }
      evt.preventDefault();
      this[`_${eventName}`](evt);
    };
  }

  // `document`'s mouseup is not gated by `evt.target`, unlike the native
  // `touchend` above: it only fires while a drag is active (the listener is
  // attached in _touchstart and removed in _touchend), and by then the
  // pointer has often moved past the wheel's own element, so requiring the
  // release to land back on it would leave the gesture never finishing.
  private _createEndListener() {
    return (evt: IosStylePickerUserEvent) => {
      if (this.source.length === 0 || !this.dragging) {
        return;
      }
      evt.preventDefault();
      this._touchend();
    };
  }

  // Unlike touchstart/touchend, a move is checked against the viewport
  // rather than `evt.target`: a mouse that is dragged outside the wheel
  // stops matching `equalOrContains` and would otherwise freeze mid-drag
  // (no further move or up event ever reaches it). Leaving the viewport is
  // instead treated as an immediate release, so the gesture ends right
  // there with whatever momentum was already gathered. The check is against
  // the viewport, not the wheel's own small element: real browsers don't
  // deliver a mousemove per pixel, so an ordinary drag easily jumps outside
  // a ~150px-tall element between two consecutive events, which would wrongly
  // end the gesture before it gathers any movement at all.
  private _createMoveListener() {
    return (evt: IosStylePickerUserEvent) => {
      if (this.source.length === 0) {
        return;
      }
      evt.preventDefault();
      if (!this._isWithinViewport(evt)) {
        this._touchend();
        return;
      }
      this._touchmove(evt);
    };
  }

  private _isWithinViewport(evt: IosStylePickerUserEvent) {
    const touch = (evt as TouchEvent).touches?.[0];
    const clientX = touch ? touch.clientX : (evt as MouseEvent).clientX;
    const clientY = touch ? touch.clientY : (evt as MouseEvent).clientY;

    return (
      clientX >= 0 &&
      clientX <= window.innerWidth &&
      clientY >= 0 &&
      clientY <= window.innerHeight
    );
  }

  private _createWheelListener() {
    return (evt: WheelEvent) => {
      if (!this.html?.equalOrContains(evt.target)) {
        return;
      }
      if (this.source.length === 0) {
        return;
      }
      const deltaY = this._wheelDeltaPx(evt);
      // No vertical movement (a horizontal swipe, shift+wheel): not ours.
      // Leave it to the page (so it can still scroll sideways over the
      // picker), and don't let it disturb a snap-back or the momentum
      // tracking, which it would otherwise reset mid-gesture.
      if (deltaY === 0) {
        return;
      }
      evt.preventDefault();
      this._wheel(deltaY);
    };
  }

  /**
   * evt.deltaY in pixels. Most browsers already report pixels, but Firefox
   * reports a mouse wheel in lines (deltaMode 1, about 3 per notch), which
   * read as pixels barely moved the wheel at all. A line is taken as one
   * item and a page as the picker's height.
   */
  private _wheelDeltaPx(evt: WheelEvent) {
    switch (evt.deltaMode) {
      case WheelEvent.DOM_DELTA_LINE:
        return evt.deltaY * this.itemHeight;
      case WheelEvent.DOM_DELTA_PAGE:
        return evt.deltaY * this.targetElement.offsetHeight;
      default:
        return evt.deltaY;
    }
  }

  private _wheel(deltaY: number) {
    const scrollAdd = deltaY / this.itemHeight;

    if (this.variant === 'infinite') {
      this._stop();
      window.clearTimeout(this.wheelEndTimer);
      this.scroll = this._moveTo(
        normalize(scrollAdd + this.scroll, this.source.length)
      );
      this.wheelEndTimer = window.setTimeout(() => {
        this._snapAfterWheel();
      }, WHEEL_GESTURE_GAP_MS);
      return;
    }

    // Only a non-infinite wheel has ends to overscroll, so only it needs
    // to tell a finger from the momentum tail.
    const momentum = this._isWheelMomentum(scrollAdd);
    const pushing = (dir: 'none' | 'low' | 'high') =>
      (dir === 'low' && scrollAdd < 0) || (dir === 'high' && scrollAdd > 0);

    // Already snapping back from an overscroll on this side, and this tick
    // would only push further the same way: it is the trackpad's momentum
    // tail (see snapBackDirection), so commit to the snap-back already
    // under way and ignore it; a tick the other way (genuinely trying to
    // scroll back into range) is still handled normally below.
    if (pushing(this.snapBackDirection)) {
      // The tail is still coming: keep ignoring it until it goes quiet.
      this._holdSnapBackDirection();
      return;
    }

    // Past an end and the momentum tail has just started: the finger has
    // lifted, so stop following the input and let the snap-back started by
    // the previous tick run its course.
    const overscrolled = this._overscrollDirection(this.scroll);
    if (momentum && pushing(overscrolled)) {
      this.snapBackDirection = overscrolled;
      this._holdSnapBackDirection();
      return;
    }

    this._stop();
    window.clearTimeout(this.wheelEndTimer);

    // Add the tick to the *undamped* position, then damp the result, so
    // that pushing on past an end keeps stretching further instead of
    // compounding the damping tick after tick. Momentum arriving at an end
    // only bumps a little past it; a finger pushing on can stretch further.
    this.scroll = this._moveTo(
      this._rubberBand(
        this._unRubberBand(this.scroll) + scrollAdd,
        momentum ? MOMENTUM_MAX_OVERSCROLL : this.maxOverscroll
      )
    );

    // Rubber-banding past either end: start snapping back right away
    // instead of waiting out the usual "has wheeling stopped?" debounce
    // below. While the finger keeps pushing, each further tick interrupts
    // that snap-back and stretches the wheel again, so it follows the
    // finger; once the momentum tail takes over it is latched and ignored.
    const dir = this._overscrollDirection(this.scroll);
    if (dir !== 'none') {
      if (momentum) {
        this.snapBackDirection = dir;
        this._holdSnapBackDirection();
      } else {
        this._clearSnapBackDirection();
      }
      this._snapAfterWheel();
      return;
    }

    this._clearSnapBackDirection();
    this.wheelEndTimer = window.setTimeout(() => {
      this._snapAfterWheel();
    }, WHEEL_GESTURE_GAP_MS);
  }

  /**
   * Guesses whether this wheel tick belongs to a trackpad's momentum tail
   * rather than to a finger still on the trackpad. Browsers don't expose
   * that, but the tail is easy to spot: same-direction deltas that only
   * ever shrink, tick after tick, while a finger's deltas wobble or hold
   * steady. Any pause or change of direction starts a new gesture.
   */
  private _isWheelMomentum(scrollAdd: number) {
    const now = Date.now();
    const sign = Math.sign(scrollAdd);
    if (
      now - this.lastWheelTime > WHEEL_GESTURE_GAP_MS ||
      sign !== this.lastWheelSign
    ) {
      this.recentWheelDeltas = [];
    }
    this.lastWheelTime = now;
    this.lastWheelSign = sign;

    const deltas = this.recentWheelDeltas;
    deltas.push(Math.abs(scrollAdd));
    if (deltas.length > MOMENTUM_TICKS) deltas.shift();

    return (
      deltas.length === MOMENTUM_TICKS &&
      deltas.every((d, i) => i === 0 || d <= deltas[i - 1]) &&
      deltas[deltas.length - 1] < deltas[0] * MOMENTUM_DECAY
    );
  }

  private _overscrollDirection(scroll: number): 'none' | 'low' | 'high' {
    if (scroll < 0) return 'low';
    if (scroll > this.source.length - 1) return 'high';
    return 'none';
  }

  /** (Re)starts the countdown that releases snapBackDirection once the wheel goes quiet. */
  private _holdSnapBackDirection() {
    window.clearTimeout(this.snapBackReleaseTimer);
    this.snapBackReleaseTimer = window.setTimeout(() => {
      this.snapBackDirection = 'none';
    }, WHEEL_GESTURE_GAP_MS);
  }

  private _clearSnapBackDirection() {
    window.clearTimeout(this.snapBackReleaseTimer);
    this.snapBackDirection = 'none';
  }

  private async _snapAfterWheel() {
    let target = Math.round(this.scroll);
    if (this.variant !== 'infinite') {
      target =
        target < 0
          ? 0
          : target > this.source.length - 1
          ? this.source.length - 1
          : target;
    }

    if (target === this.scroll) {
      this._selectByScroll(target);
      return;
    }

    const t = Math.sqrt(Math.abs(target - this.scroll) / this.sensitivity);
    await this._animateToScroll(this.scroll, target, t, 'easeOutQuart');
    this._selectByScroll(target);
  }

  private _touchstart(evt: IosStylePickerUserEvent) {
    if (!this.html) {
      throw new Error('this.html does not exists');
    }

    window.clearTimeout(this.wheelEndTimer);
    // A drag is a fresh gesture: it must not inherit a wheel snap-back's
    // "ignore this direction" state, or later wheel ticks would be dropped.
    this._clearSnapBackDirection();
    this.html.addEventListener('touchmove', this.events.touchmove);
    document.addEventListener('mousemove', this.events.touchmove);
    this.dragging = true;

    const eventY =
      (evt as MouseEvent).clientY ?? (evt as TouchEvent).touches[0].clientY;
    this.touchData.startY = eventY;
    this.touchData.yArr = [[eventY, new Date().getTime()]];
    this.touchData.touchScroll = this.scroll;
    this._stop();
  }

  private _touchmove(evt: IosStylePickerUserEvent) {
    const eventY =
      (evt as MouseEvent).clientY ?? (evt as TouchEvent).touches[0].clientY;
    this.touchData.yArr.push([eventY, new Date().getTime()]);
    if (this.touchData.yArr.length > 5) {
      this.touchData.yArr.unshift();
    }

    const scrollAdd = (this.touchData.startY - eventY) / this.itemHeight;
    const baseMoveToControl = scrollAdd + this.scroll;
    const moveToScroll =
      this.variant === 'infinite'
        ? normalize(baseMoveToControl, this.source.length)
        : this._rubberBand(baseMoveToControl); // 무한 스크롤이 아니면 스크롤이 좀 덜 되게 조정

    this.touchData.touchScroll = this._moveTo(moveToScroll);
  }

  /**
   * Damps `value` once it passes either end of a non-infinite source,
   * asymptotically approaching `maxOverscroll` past the boundary instead of
   * growing without limit (previously a flat 0.3x of however far past the
   * end the input went). Keeps the eventual snap-back animation short and
   * roughly constant regardless of how hard the wheel was dragged/scrolled.
   */
  private _rubberBand(value: number, max = this.maxOverscroll) {
    if (value < 0) {
      const over = -value;
      return -((max * over) / (over + max));
    }
    // Measured from the last item (length - 1), mirroring the first item
    // (0) above. It used to be measured from `length`, one past the last
    // item, so that end moved a full item undamped before any resistance
    // and could overshoot almost twice as far as the other end.
    const last = this.source.length - 1;
    if (value > last) {
      const over = value - last;
      return last + (max * over) / (over + max);
    }
    return value;
  }

  /** Inverse of _rubberBand (with the default cap): damped position → raw input. */
  private _unRubberBand(scroll: number) {
    const max = this.maxOverscroll;
    // Just short of the cap, where the inverse would blow up.
    const damped = (over: number) => Math.min(over, max * 0.999);
    if (scroll < 0) {
      const over = damped(-scroll);
      return -((max * over) / (max - over));
    }
    const last = this.source.length - 1;
    if (scroll > last) {
      const over = damped(scroll - last);
      return last + (max * over) / (max - over);
    }
    return scroll;
  }

  private _getInitV() {
    if (this.touchData.yArr.length === 1) {
      return 0;
    }

    const startTime = this.touchData.yArr[this.touchData.yArr.length - 2][1];
    const endTime = this.touchData.yArr[this.touchData.yArr.length - 1][1];
    const startY = this.touchData.yArr[this.touchData.yArr.length - 2][0];
    const endY = this.touchData.yArr[this.touchData.yArr.length - 1][0];

    const v =
      (((startY - endY) / this.itemHeight) * 1000) / (endTime - startTime);
    const sign = v > 0 ? 1 : -1;

    return Math.abs(v) > 30 ? 30 * sign : v;
  }

  private _touchend() {
    if (!this.html) {
      throw new Error('this.html does not exists.');
    }

    this.html.removeEventListener('touchmove', this.events.touchmove);
    document.removeEventListener('mousemove', this.events.touchmove);
    this.dragging = false;

    const v = this._getInitV(/*touchData*/);

    this.scroll = this.touchData.touchScroll;
    this._animateMoveByInitV(v);
  }

  private _create(source: IosStylePickerSourceItem[]) {
    if (!source.length) {
      throw new Error('source does not exists.');
    }
    if (this.variant === 'infinite') {
      let concatSource: IosStylePickerSourceItem[] = [...source];
      while (concatSource.length < this.wheelCount / 2) {
        concatSource = concatSource.concat(source);
      }
      source = concatSource;
    }
    this.source = source;

    this.html = new IosStylePickerHtml({
      container: this.targetElement,
      source: this.source,
      isInfinite: this.variant === 'infinite',
      wheelCount: this.wheelCount,
      itemAngle: this.itemAngle,
      itemHeight: this.itemHeight,
      radius: this.radius,
    });
  }

  private _moveTo(scroll: number) {
    if (!this.html) throw new Error('html does not exists');

    if (this.variant === 'infinite') {
      scroll = normalize(scroll, this.source.length);
    }

    this.html.scroll(scroll);
    if (this.onSelect) {
      const currentScroll =
        Math.round(scroll) > this.source.length - 1
          ? this.source.length - 1
          : Math.round(scroll);

      this.onSelect(this.source[Math.round(currentScroll)]);
    }

    return scroll;
  }

  async _animateMoveByInitV(initV: number) {
    if (this.variant === 'infinite') {
      const a = initV > 0 ? -this.sensitivity : this.sensitivity;
      const t = Math.abs(initV / a);
      const totalScrollLen = initV * t + (a * t * t) / 2;
      const finalScroll = Math.round(this.scroll + totalScrollLen);

      await this._animateToScroll(this.scroll, finalScroll, t, 'easeOutQuart');
    } else if (this.scroll < 0 || this.scroll > this.source.length - 1) {
      const finalScroll = this.scroll < 0 ? 0 : this.source.length - 1;

      await this._animateToScroll(
        this.scroll,
        finalScroll,
        Math.sqrt(Math.abs((this.scroll - finalScroll) / this.exceedA))
      );
    } else {
      const a = initV > 0 ? -this.sensitivity : this.sensitivity;
      let t = Math.abs(initV / a);
      let totalScrollLen = initV * t + (a * t * t) / 2;
      let finalScroll = Math.round(this.scroll + totalScrollLen);
      finalScroll =
        finalScroll < 0
          ? 0
          : finalScroll > this.source.length - 1
          ? this.source.length - 1
          : finalScroll;

      totalScrollLen = finalScroll - this.scroll;
      t = Math.sqrt(Math.abs(totalScrollLen / a));
      await this._animateToScroll(this.scroll, finalScroll, t, 'easeOutQuart');
    }
    this._selectByScroll(this.scroll);
  }

  _animateToScroll(
    initScroll: number,
    finalScroll: number,
    t: number,
    easingName: keyof typeof easing = 'easeOutQuart'
  ) {
    if (initScroll === finalScroll || t === 0) {
      this._moveTo(initScroll);
      return;
    }

    const start = new Date().getTime() / 1000;
    const totalScrollLen = finalScroll - initScroll;

    return new Promise<void>((resolve) => {
      this.moving = true;
      const tick = () => {
        const pass = new Date().getTime() / 1000 - start;

        if (pass < t) {
          this.scroll = this._moveTo(
            initScroll + easing[easingName](pass / t) * totalScrollLen
          );
          this.moveT = requestAnimationFrame(tick);
        } else {
          resolve();
          this._stop();
          this.scroll = this._moveTo(initScroll + totalScrollLen);
        }
      };
      tick();
    });
  }

  private _stop() {
    this.moving = false;
    cancelAnimationFrame(this.moveT);
  }

  private _selectByScroll(scroll: number) {
    scroll = normalize(scroll, this.source.length) | 0;
    if (scroll > this.source.length - 1) {
      scroll = this.source.length - 1;
      this._moveTo(scroll);
    }
    this._moveTo(scroll);
    this.scroll = scroll;
    this.selected = this.source[scroll];
    if (this.onChange) {
      this.onChange(this.selected);
    }
  }

  selectByCurrentHour(currentHour: number) {
    if (!this.moving) {
      this._selectByScroll(currentHour);
    }
  }

  select(value: number) {
    for (let i = 0; i < this.source.length; i++) {
      if (this.source[i].value === value) {
        // also clears `moving` so a programmatic select during inertia
        // doesn't leave the picker thinking it is still animating
        this._stop();
        // and drops any wheel snap-back's "ignore this direction" state,
        // which would otherwise outlive the value it was guarding
        this._clearSnapBackDirection();
        const finalScroll = i;
        this._selectByScroll(finalScroll);
        return;
      }
    }
    throw new Error(`can't find value: ${value}`);
  }

  /**
   * Updates item labels in place, keeping the current selection and scroll.
   * `source` must contain the same values in the same order as the original.
   */
  updateSourceText(source: IosStylePickerSourceItem[]) {
    const len = source.length;
    if (!len || this.source.length % len !== 0) {
      throw new Error('updateSourceText: source length mismatch');
    }
    const nextSource = this.source.map((item, i) => {
      const next = source[i % len];
      if (next.value !== item.value) {
        throw new Error('updateSourceText: source values must not change');
      }
      return { ...item, text: next.text };
    });
    const selectedIndex = this.source.indexOf(this.selected);
    this.source = nextSource;
    if (selectedIndex !== -1) {
      this.selected = nextSource[selectedIndex];
    }
    this.html?.updateText(nextSource);
  }

  async updateAmPm(value: number) {
    const index = this.source.findIndex((item) => item.value === value);
    if (index === -1) {
      throw new Error(`Can't find value: ${value}`);
    }
    const initScroll = this.scroll;
    const finalScroll = index;

    const t = Math.sqrt(
      Math.abs((finalScroll - initScroll) / this.sensitivity)
    );
    await this._animateToScroll(initScroll, finalScroll, t);
  }

  destroy() {
    this._stop();
    window.clearTimeout(this.wheelEndTimer);
    this._clearSnapBackDirection();

    this.html?.removeEventListener('touchstart', this.events.touchstart);
    this.html?.removeEventListener('touchmove', this.events.touchmove);
    this.html?.removeEventListener('touchend', this.events.touchend);
    this.html?.removeEventListener('wheel', this.events.wheel);
    document.removeEventListener('mousedown', this.events.touchstart);
    document.removeEventListener('mousemove', this.events.touchmove);
    document.removeEventListener('mouseup', this.events.mouseup);

    this.html?.clear();
  }
}

export default IosStylePicker;
