import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Camera, Flame, PencilLine, Search } from "lucide-react";
import { getCategoryLabel, searchFoods, type FoodItem } from "@/lib/foodDatabase";

interface Props {
  onSelect: (food: FoodItem) => void;
  onPhoto: () => void;
  onManual: () => void;
}

/**
 * The first step of logging: pick from the bundled food table, or choose one of
 * the two other routes in.
 */
export default function FoodSearchStep({ onSelect, onPhoto, onManual }: Props) {
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  // Derived during render rather than synced into state by an effect — the
  // results are a pure function of the query.
  const results = useMemo(() => searchFoods(query), [query]);

  useEffect(() => {
    // Deferred a frame: the dialog animates in, and focusing mid-transition
    // makes Safari scroll the page under the overlay.
    const timer = setTimeout(() => searchRef.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          ref={searchRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search foods…"
          className="pl-9"
          aria-label="Search foods"
          // The list below is the results; announce changes without moving focus.
          aria-controls="food-search-results"
        />
      </div>

      <ScrollArea className="h-64 rounded-md border sm:h-72">
        <div id="food-search-results" aria-live="polite">
          {results.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Nothing matched “{query}”. Scan a label or enter it manually instead.
            </p>
          ) : (
            <ul className="divide-y">
              {results.map((food) => (
                <li key={food.name}>
                  <button
                    type="button"
                    onClick={() => onSelect(food)}
                    className="flex w-full items-center justify-between gap-3 p-3 text-left transition-colors hover:bg-muted/50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{food.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {food.quantity} {food.unit} &middot; {getCategoryLabel(food.category)}
                      </span>
                    </span>
                    <Badge variant="secondary" className="shrink-0 gap-1">
                      <Flame className="h-3 w-3" aria-hidden />
                      {food.calories}
                    </Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </ScrollArea>

      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="button" variant="outline" onClick={onPhoto} className="gap-2">
          <Camera className="h-4 w-4" aria-hidden />
          Scan a photo
        </Button>
        <Button type="button" variant="outline" onClick={onManual} className="gap-2">
          <PencilLine className="h-4 w-4" aria-hidden />
          Enter manually
        </Button>
      </div>
    </div>
  );
}
