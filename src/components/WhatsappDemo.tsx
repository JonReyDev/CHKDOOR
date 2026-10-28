import { useEffect, useRef, useState } from "react";
import { CheckCheck, Phone, Video } from "lucide-react";

type ChatMessage = { id: number; from: "user" | "bot"; text: string; time: string };

const QUICK_REPLIES = [
  { key: "entrada", label: "Entrada" },
  { key: "salida", label: "Salida" },
  { key: "vacaciones", label: "Vacaciones" },
] as const;

type ReplyKey = (typeof QUICK_REPLIES)[number]["key"];

const INITIAL_MESSAGES: ChatMessage[] = [
  { id: 1, from: "user", text: "Entrada", time: "8:58" },
  {
    id: 2,
    from: "bot",
    text: "¡Hola, Mariana! Registro tu entrada a las 8:58 a. m. Tu jornada ha comenzado.",
    time: "8:58",
  },
];

function botResponse(key: ReplyKey, time: string): string {
  switch (key) {
    case "entrada":
      return `¡Hola, Mariana! Registro tu entrada a las ${time}. Tu jornada ha comenzado. Que tengas excelente día.`;
    case "salida":
      return `Salida registrada a las ${time}. Hoy laboraste 8 h 04 min (0 h extra). ¡Buen descanso!`;
    case "vacaciones":
      return "Tienes 12 días de vacaciones disponibles. Envíame las fechas (ej. 10/12 al 14/12) y se las mando a RH para su aprobación.";
  }
}

function getTimes(date: Date) {
  return {
    short: date.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false }),
    long: date.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", hour12: true }),
  };
}

/** Landing demo: a phone-styled WhatsApp chat that responds to quick replies locally. */
export default function WhatsappDemo() {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [typing, setTyping] = useState(false);
  const nextId = useRef(3);
  const replyTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (replyTimer.current !== null) window.clearTimeout(replyTimer.current);
  }, []);

  const send = (key: ReplyKey, label: string) => {
    if (typing) return;
    const now = new Date();
    const { short, long } = getTimes(now);
    const userId = nextId.current++;
    const botId = nextId.current++;
    const userMessage: ChatMessage = { id: userId, from: "user", text: label, time: short };
    const response: ChatMessage = { id: botId, from: "bot", text: botResponse(key, long), time: short };
    setMessages((current) => [...current, userMessage].slice(-6));
    setTyping(true);
    replyTimer.current = window.setTimeout(() => {
      setTyping(false);
      setMessages((current) => [...current, response].slice(-6));
      replyTimer.current = null;
    }, 900);
  };

  return (
    <div
      data-testid="whatsapp-demo"
      className="relative mx-auto w-full max-w-[340px] rounded-[2.5rem] border-[10px] border-[#35101b] bg-[#35101b] shadow-2xl shadow-black/25"
    >
      <div className="overflow-hidden rounded-[1.8rem] bg-[#EBD1C7]">
        <div className="flex items-center gap-3 bg-[#68192F] px-4 py-3 text-white">
          <div className="grid size-9 place-items-center rounded-full bg-[#CEEF06] font-bold text-[#35101b]">
            CH
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">Checador</p>
            <p className="text-[11px] text-white/70" aria-live="polite">
              {typing ? "escribiendo..." : "en línea"}
            </p>
          </div>
          <Video aria-hidden="true" className="size-4 opacity-80" />
          <Phone aria-hidden="true" className="size-4 opacity-80" />
        </div>

        <div className="flex h-[360px] flex-col justify-end gap-2 overflow-hidden px-3 py-4">
          <p className="mx-auto mb-1 rounded-md bg-white/80 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#68192F]/70">
            Hoy
          </p>
          <div aria-live="polite" className="flex flex-col gap-2 overflow-hidden">
            {messages.map((message) => (
              <div
                key={message.id}
                className={
                  message.from === "user"
                    ? "ml-auto max-w-[80%] rounded-lg rounded-tr-none bg-[#CEEF06]/70 px-3 py-1.5 text-[13px] text-[#35101b] shadow-sm"
                    : "mr-auto max-w-[85%] rounded-lg rounded-tl-none bg-white px-3 py-1.5 text-[13px] text-[#35101b] shadow-sm"
                }
              >
                <p className="leading-snug">{message.text}</p>
                <p className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-[#68192F]/55">
                  {message.time}
                  {message.from === "user" && <CheckCheck aria-hidden="true" className="size-3 text-[#4C9FAD]" />}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex gap-2 border-t border-[#68192F]/10 bg-white/60 px-3 py-3">
          {QUICK_REPLIES.map((reply) => (
            <button
              key={reply.key}
              type="button"
              disabled={typing}
              data-testid={`whatsapp-demo-${reply.key}-button`}
              onClick={() => send(reply.key, reply.label)}
              className="flex-1 cursor-pointer rounded-full bg-white px-2 py-1.5 text-xs font-semibold text-[#68192F] shadow-sm transition hover:bg-[#CEEF06]/40 active:scale-95 disabled:cursor-wait disabled:opacity-60"
            >
              {reply.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
