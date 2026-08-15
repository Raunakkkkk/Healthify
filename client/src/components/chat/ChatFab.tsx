import { useState } from "react";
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

  return (
    <>
      {!open && (
        <Button
          size="icon"
          onClick={() => setOpen(true)}
          aria-label="Open the nutrition assistant"
          className="fixed bottom-6 right-6 z-40 h-14 w-14 rounded-full shadow-lg transition-transform hover:scale-105"
        >
          <MessageCircle className="h-6 w-6" />
        </Button>
      )}

      <ChatPanel open={open} onClose={() => setOpen(false)} />
    </>
  );
}
