// Excalidraw matches the tool shortcuts (1 selection, 2 rectangle, 3 diamond,
// ...) against `event.key`. On AZERTY the unshifted number row produces
// punctuation (`&`, `é`, `"`, ...), so those shortcuts never fire. Only
// Shift+digit yields a digit, and Excalidraw already uses Shift+1/2/3 for
// zoom-to-fit.
//
// `event.code` names the physical key ("Digit2") independently of the layout,
// so rewrite `key` to the digit before Excalidraw's window handler runs. Shift
// and the other modifiers are left alone to keep the zoom shortcuts working,
// and editable fields are skipped so `é`, `&`, ... can still be typed.

const DIGIT_BY_CODE = {
  Digit0: "0",
  Digit1: "1",
  Digit2: "2",
  Digit3: "3",
  Digit4: "4",
  Digit5: "5",
  Digit6: "6",
  Digit7: "7",
  Digit8: "8",
  Digit9: "9",
};

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

const isEditable = (node) =>
  node instanceof HTMLElement &&
  (node.isContentEditable || EDITABLE_TAGS.has(node.tagName));

export function installDigitShortcuts(win = window) {
  win.addEventListener(
    "keydown",
    (event) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }

      const digit = DIGIT_BY_CODE[event.code];
      if (!digit || event.key === digit) return;

      if (isEditable(event.target) || isEditable(win.document.activeElement)) {
        return;
      }

      // The event object is mutable, so Excalidraw (and React) see the digit
      // without the event being re-dispatched.
      Object.defineProperty(event, "key", {
        configurable: true,
        value: digit,
      });
    },
    true,
  );
}
