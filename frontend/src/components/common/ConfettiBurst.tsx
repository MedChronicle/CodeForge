import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

const DEFAULT_COLORS = ['#8b5cf6', '#22d3ee', '#34d399', '#fbbf24', '#fb7185'];

export interface ConfettiBurstProps {
  show: boolean;
  /** Number of pieces. */
  count?: number;
  /** Seconds each piece is in the air. */
  duration?: number;
  /** Burst point as percentages of the screen. */
  origin?: { x: number; y: number };
  colors?: string[];
  /** Called once the burst ends. Use it to set show back to false. */
  onComplete?: () => void;
}

const random = (min: number, max: number) => min + Math.random() * (max - min);

function createPieces(count: number, origin: { x: number; y: number }, colors: string[]) {
  return Array.from({ length: count }, (_, id) => {
    const angle = random(-Math.PI, 0); // upward half circle
    const power = random(12, 40);
    const peakX = origin.x + Math.cos(angle) * power;
    const peakY = origin.y + Math.sin(angle) * power;
    const shape = id % 3;

    return {
      id,
      color: colors[id % colors.length],
      // Start, peak of the throw, then drift down with gravity.
      x: [`${origin.x}vw`, `${peakX}vw`, `${peakX + random(-6, 6)}vw`],
      y: [`${origin.y}vh`, `${peakY}vh`, `${peakY + random(30, 55)}vh`],
      rotate: random(-720, 720),
      flip: random(360, 1080),
      delay: random(0, 0.12),
      width: shape === 0 ? 6 : 8,
      height: shape === 0 ? 12 : 8,
      radius: shape === 2 ? '50%' : '2px',
    };
  });
}

type PiecesProps = Required<Pick<ConfettiBurstProps, 'count' | 'duration' | 'origin' | 'colors'>>;

/** Randomised once on mount, so parent re-renders don't move pieces mid-flight. */
function Pieces({ count, duration, origin, colors }: PiecesProps) {
  const [pieces] = useState(() => createPieces(count, origin, colors));

  return (
    <motion.div
      aria-hidden="true"
      exit={{ opacity: 0 }}
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      {pieces.map((piece) => (
        <motion.span
          key={piece.id}
          initial={{ x: piece.x[0], y: piece.y[0], opacity: 1, scale: 0.4 }}
          animate={{
            x: piece.x,
            y: piece.y,
            opacity: [1, 1, 0],
            scale: 1,
            rotate: piece.rotate,
            rotateX: piece.flip,
          }}
          transition={{
            duration,
            delay: piece.delay,
            ease: 'linear',
            x: { duration, delay: piece.delay, times: [0, 0.4, 1], ease: ['easeOut', 'linear'] },
            y: { duration, delay: piece.delay, times: [0, 0.4, 1], ease: ['easeOut', 'easeIn'] },
            opacity: { duration, delay: piece.delay, times: [0, 0.75, 1] },
          }}
          className="absolute left-0 top-0"
          style={{
            width: piece.width,
            height: piece.height,
            borderRadius: piece.radius,
            backgroundColor: piece.color,
          }}
        />
      ))}
    </motion.div>
  );
}

export function ConfettiBurst({
  show,
  count = 60,
  duration = 1.8,
  origin = { x: 50, y: 50 },
  colors = DEFAULT_COLORS,
  onComplete,
}: ConfettiBurstProps) {
  const reduceMotion = useReducedMotion();
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!show) return;
    const total = reduceMotion ? 0 : (duration + 0.12) * 1000;
    const timer = window.setTimeout(() => onCompleteRef.current?.(), total);
    return () => window.clearTimeout(timer);
  }, [show, duration, reduceMotion]);

  return (
    <AnimatePresence>
      {show && !reduceMotion && (
        <Pieces key="confetti" count={count} duration={duration} origin={origin} colors={colors} />
      )}
    </AnimatePresence>
  );
}
