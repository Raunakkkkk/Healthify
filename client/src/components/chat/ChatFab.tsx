import { useRef, useState } from "react";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import ChatPanel from "./ChatPanel";

/**
 * The assistant's entry point.
 *
 * Mounted once in the layout so the conversation survives navigation — moving
 * from the dashboard to the meals screen mid-turn should not abandon it. The
 * panel is not rendered at all while closed, so the history query does not run
 * for users who never open it.
 */
export default function ChatFab() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  /*
    Closing returns focus to this button.

    The panel is unmounted on close, and a keyboard user whose focused element
    disappears is dropped back to the top of the document — so dismissing the
    assistant would cost them every tab stop they had already passed. Deferred
    to the next frame because the button does not exist until this render
    commits.
  */
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => buttonRef.current?.focus());
  };

  return (
    <>
      {!open && (
        <Button
          ref={buttonRef}
          size="icon"
          onClick={() => setOpen(true)}
          aria-label="Open the nutrition assistant"
          className="fixed bottom-5 right-5 z-40 h-14 w-14 rounded-full shadow-lg transition-transform hover:scale-105 sm:bottom-6 sm:right-6"
        >
          <MessageCircle className="h-6 w-6" aria-hidden />
        </Button>
      )}

      <ChatPanel open={open} onClose={close} />
    </>
  );
}
