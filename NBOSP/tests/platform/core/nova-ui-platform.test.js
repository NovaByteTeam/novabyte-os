// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../js/libraries/os.nova-ui/nova-ui.js';

function mount(html) {
  document.body.innerHTML = html;
  return document.body.firstElementChild;
}
const key = (target, value, extra = {}) => target.dispatchEvent(
  new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true, ...extra }));
const listen = (element, type) => {
  const spy = vi.fn();
  element.addEventListener(type, event => spy(event.detail));
  return spy;
};

afterEach(() => { document.body.innerHTML = ''; });

describe('sheet detents', () => {
  it('sorts and filters stops, steps with arrows and asks to close below the lowest', () => {
    const sheet = mount('<nova-sheet open placement="bottom" detents="0.9 junk 0.4 7"></nova-sheet>');
    const panel = sheet.querySelector('.nova-sheet-panel');
    const grabber = sheet.querySelector('.nova-sheet-grabber');
    const changes = listen(sheet, 'detentchange');
    const closes = listen(sheet, 'close');
    expect(panel.style.height).toBe('40%');
    key(grabber, 'ArrowUp');
    key(grabber, 'ArrowUp');
    expect(panel.style.height).toBe('90%');
    expect(changes).toHaveBeenCalledTimes(1);
    key(grabber, 'ArrowDown');
    key(grabber, 'ArrowDown');
    expect(closes).toHaveBeenCalledTimes(1);
    sheet.removeAttribute('detents');
    expect(sheet.querySelector('.nova-sheet-grabber')).toBeNull();
    expect(panel.style.height).toBe('');
  });

  it('ends a drag that never saw its pointer up', () => {
    const sheet = mount('<nova-sheet open placement="bottom" detents="0.4 0.9"></nova-sheet>');
    const panel = sheet.querySelector('.nova-sheet-panel');
    const grabber = sheet.querySelector('.nova-sheet-grabber');
    Object.defineProperty(sheet, 'clientHeight', { value: 500 });
    Object.defineProperty(panel, 'offsetHeight', { value: 200 });
    // jsdom rejects capture for synthetic pointers.
    grabber.setPointerCapture = () => {};
    const pointer = (type, clientY, buttons) => grabber.dispatchEvent(
      new MouseEvent(type, { bubbles: true, clientY, button: 0, buttons }));
    pointer('pointerdown', 400, 1);
    pointer('pointermove', 300, 1);
    expect(panel.style.height).toBe('60%');
    // The sheet left the page before the button was released. Chromium fires
    // neither pointerup nor pointercancel at a capture target that is gone.
    sheet.remove();
    document.body.append(sheet);
    expect(panel.style.height).toBe('40%');
    // A pointer that passes over the grabber with no button pressed is not a drag.
    pointer('pointerdown', 400, 1);
    pointer('pointermove', 300, 0);
    expect(panel.style.height).toBe('40%');
    pointer('pointermove', 200, 0);
    expect(panel.style.height).toBe('40%');
  });
});

describe('nova-carousel', () => {
  it('clamps, makes hidden slides inert and hides controls for one slide', async () => {
    const carousel = mount('<nova-carousel selected="9"><div>a</div><div>b</div></nova-carousel>');
    const track = carousel.querySelector('.nova-carousel-track');
    expect(carousel.selected).toBe(1);
    expect(track.children[0].inert).toBe(true);
    const changes = listen(carousel, 'change');
    key(track, 'ArrowLeft');
    key(track, 'ArrowLeft');
    expect(changes.mock.calls).toEqual([[{ selected: 0 }]]);
    track.children[1].remove();
    await Promise.resolve();
    expect(carousel.querySelector('.nova-carousel-controls').hidden).toBe(true);
    carousel.append(document.createElement('div'));
    await Promise.resolve();
    expect(track.children).toHaveLength(2);
  });
});

describe('carousel mouse drag', () => {
  it('pages after a long drag and ignores touch', () => {
    const carousel = mount('<nova-carousel><div>a</div><div>b</div></nova-carousel>');
    const track = carousel.querySelector('.nova-carousel-track');
    Object.defineProperty(track, 'clientWidth', { value: 300 });
    // jsdom rejects capture for synthetic pointers.
    track.setPointerCapture = () => {};
    const drag = pointerType => {
      for (const [type, clientX, buttons] of [['pointerdown', 200, 1], ['pointermove', 100, 1], ['pointerup', 100, 0]]) {
        const event = new MouseEvent(type, { bubbles: true, clientX, buttons });
        Object.defineProperty(event, 'pointerType', { value: pointerType });
        track.firstElementChild.dispatchEvent(event);
      }
    };
    drag('touch');
    expect(carousel.selected).toBe(0);
    drag('mouse');
    expect(carousel.selected).toBe(1);
  });
});

describe('nova-hotkey-recorder', () => {
  it('records, rejects unusable keys, cancels and clears', () => {
    const recorder = mount('<nova-hotkey-recorder value="ctrl+k"></nova-hotkey-recorder>');
    const button = recorder.querySelector('button');
    const changes = listen(recorder, 'change');
    const leaked = vi.fn();
    document.addEventListener('keydown', leaked);
    button.click();
    key(button, 'Shift', { shiftKey: true });
    key(button, 'a');
    key(button, '+', { ctrlKey: true });
    key(button, 'Escape');
    expect(recorder.value).toBe('ctrl+k');
    button.click();
    key(button, 'P', { ctrlKey: true, shiftKey: true });
    expect(recorder.value).toBe('ctrl+shift+p');
    button.click();
    key(button, 'Backspace');
    expect(recorder.value).toBe('');
    expect(changes).toHaveBeenCalledTimes(2);
    expect(leaked).not.toHaveBeenCalled();
    document.removeEventListener('keydown', leaked);
    recorder.value = 'nonsense+';
    recorder.setAttribute('disabled', '');
    expect(button.disabled).toBe(true);
  });
});

describe('nova-emoji-picker', () => {
  it('searches across categories, reports the pick and says when nothing matches', () => {
    const picker = mount('<nova-emoji-picker></nova-emoji-picker>');
    const search = picker.querySelector('input');
    const picks = listen(picker, 'pick');
    const find = text => { search.value = text; search.dispatchEvent(new Event('input')); };
    find('ROCKET');
    picker.querySelector('.nova-emoji-grid button').click();
    expect(picks).toHaveBeenCalledWith({ emoji: '🚀', name: 'rocket' });
    find('e');
    expect(picker.querySelectorAll('.nova-emoji-grid button')).toHaveLength(200);
    expect(picker.textContent).toContain('keep typing');
    find('zzzz');
    expect(picker.querySelectorAll('.nova-emoji-grid button')).toHaveLength(0);
    expect(picker.textContent).toContain('No matches');
  });
});

describe('nova-index-scrubber', () => {
  it('stays in range and reports only changes, with or without a list', () => {
    const scrubber = mount('<nova-index-scrubber letters="ABC" for="missing"></nova-index-scrubber>');
    const picks = listen(scrubber, 'pick');
    key(scrubber, 'ArrowUp');
    key(scrubber, 'End');
    key(scrubber, 'ArrowDown');
    expect(picks.mock.calls).toEqual([[{ letter: 'C' }]]);
    expect(scrubber.getAttribute('aria-valuetext')).toBe('C');
  });
});

describe('nova-fab', () => {
  it('names its button, toggles the label and disables', () => {
    const fab = mount('<nova-fab label="New note"></nova-fab>');
    const button = fab.querySelector('button');
    expect(button.getAttribute('aria-label')).toBe('New note');
    expect(fab.querySelector('.nova-fab-label').hidden).toBe(true);
    fab.setAttribute('extended', '');
    fab.setAttribute('disabled', '');
    expect(fab.querySelector('.nova-fab-label').hidden).toBe(false);
    expect(button.disabled).toBe(true);
  });
});
