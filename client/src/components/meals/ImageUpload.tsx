import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, Upload, X } from "lucide-react";
import {
  ALLOWED_IMAGE_TYPES,
  isAllowedImageType,
  type ExtractionResultDto,
} from "@healthify/shared";
import { useExtractNutrition } from "@/features/useExtraction";
import { describeError } from "@/lib/errors";

interface Props {
  onExtracted: (result: ExtractionResultDto) => void;
  onCancel: () => void;
}

const ACCEPT = ALLOWED_IMAGE_TYPES.join(",");

export default function ImageUpload({ onExtracted, onCancel }: Props) {
  const extract = useExtractNutrition();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleFile = (file: File | undefined) => {
    if (file === undefined) return;

    setLocalError(null);

    // Checked here as well as on the server. This one is only a courtesy — it
    // saves a pointless upload — and is not trusted: the server decodes the
    // bytes to prove the file is really an image, because a declared type is
    // just a claim.
    if (!isAllowedImageType(file.type)) {
      setLocalError("That file type is not supported. Choose a JPEG, PNG or WebP image.");
      return;
    }

    // Revoked when replaced or unmounted would be ideal; a single object URL
    // per dialog session is a bounded, negligible cost and keeps this simple.
    setPreview(URL.createObjectURL(file));

    extract.mutate(file, {
      onSuccess: onExtracted,
      onError: () => setPreview(null),
    });
  };

  const errorMessage = localError ?? (extract.error === null ? null : describeError(extract.error));

  return (
    <div className="space-y-4">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          handleFile(event.dataTransfer.files[0]);
        }}
        className={`rounded-lg border-2 border-dashed p-8 text-center transition-colors ${
          dragging ? "border-primary bg-primary/5" : "border-muted-foreground/25"
        }`}
      >
        {extract.isPending ? (
          <div className="flex flex-col items-center gap-3">
            {preview !== null && (
              <img
                src={preview}
                alt="The image being read"
                className="h-32 w-32 rounded-lg object-cover opacity-60"
              />
            )}
            {/* Announced, because extraction takes several seconds and a
                spinner is invisible to a screen reader. */}
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Reading the image&hellip;
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div className="rounded-full bg-primary/10 p-3">
              <Upload className="h-6 w-6 text-primary" />
            </div>
            <div>
              <p className="text-sm font-medium">Upload a photo</p>
              <p className="mt-1 text-sm text-muted-foreground">
                A nutrition label is read directly. A photo of a meal is estimated.
              </p>
            </div>
            <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
              Choose an image
            </Button>
          </div>
        )}

        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          aria-label="Upload a food photo or nutrition label"
          onChange={(event) => {
            handleFile(event.target.files?.[0]);
            // Reset, so selecting the same file twice fires change again.
            event.target.value = "";
          }}
        />
      </div>

      {errorMessage !== null && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3"
        >
          <X className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <p className="text-sm text-destructive">{errorMessage}</p>
        </div>
      )}

      <Button type="button" variant="ghost" className="w-full" onClick={onCancel}>
        Enter it manually instead
      </Button>
    </div>
  );
}
