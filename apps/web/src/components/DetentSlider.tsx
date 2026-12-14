import { useRef, type ChangeEvent } from "react";

interface DetentSliderProps {
  min: number;
  max: number;
  step: number;
  value: number;
  detentValue?: number;
  detentDurationMs?: number;
  onChange: (value: number) => void;
  ariaLabel?: string;
}

export function DetentSlider({
  min,
  max,
  step,
  value,
  detentValue,
  detentDurationMs = 280,
  onChange,
  ariaLabel,
}: DetentSliderProps) {
  const isDraggingRef = useRef<boolean>(false);
  const lastUnclampedRef = useRef<number>(value);
  const lockStartTimeRef = useRef<number | null>(null);

  const handlePointerDown = () => {
    isDraggingRef.current = true;
    lastUnclampedRef.current = value;
    lockStartTimeRef.current = null;
  };

  const handlePointerEnd = () => {
    isDraggingRef.current = false;
    lockStartTimeRef.current = null;
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = Number(event.target.value);

    if (detentValue === undefined || !isDraggingRef.current) {
      lastUnclampedRef.current = raw;
      onChange(raw);
      return;
    }

    if (lockStartTimeRef.current !== null) {
      const elapsed = performance.now() - lockStartTimeRef.current;
      if (elapsed < detentDurationMs) {
        onChange(detentValue);
        return;
      }
      lockStartTimeRef.current = null;
      lastUnclampedRef.current = raw;
      onChange(raw);
      return;
    }

    const prev = lastUnclampedRef.current;
    const crossedDetent =
      (prev < detentValue && raw >= detentValue) ||
      (prev > detentValue && raw <= detentValue);

    if (crossedDetent) {
      lockStartTimeRef.current = performance.now();
      lastUnclampedRef.current = detentValue;
      onChange(detentValue);
      return;
    }

    lastUnclampedRef.current = raw;
    onChange(raw);
  };

  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={ariaLabel}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onChange={handleChange}
    />
  );
}
