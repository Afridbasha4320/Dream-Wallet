import { ChevronRight } from "lucide-react";
import React from "react";

export const SettingsGroup = ({ children, className = "", title }: { children: React.ReactNode, className?: string, title?: string }) => (
  <div className={`mb-7 ${className}`}>
    {title && <h4 className="mb-1.5 px-4 text-[13px] font-normal uppercase tracking-[0.02em] text-muted-foreground">{title}</h4>}
    <div className="group-list">
      {children}
    </div>
  </div>
);

export const SettingsRow = ({
  icon: Icon,
  iconBg,
  title,
  titleClass,
  description,
  value,
  onClick,
  children
}: {
  icon: any,
  iconBg: string,
  title: string,
  titleClass?: string,
  description?: string,
  value?: string | React.ReactNode,
  onClick?: () => void,
  children?: React.ReactNode
}) => (
  <div
    onClick={onClick}
    className={`group relative flex min-h-[52px] items-center justify-between gap-3 bg-card px-4 py-2.5 shadow-none transition-[background-color] duration-150 after:pointer-events-none after:absolute after:bottom-0 after:start-[60px] after:end-0 after:h-px after:bg-border last:after:hidden ${onClick ? 'cursor-pointer hover:bg-muted/70 active:bg-secondary/80' : ''}`}
  >
    <div className="flex min-w-0 max-w-[62%] shrink-0 items-center gap-3.5">
      <div
        className={`grid size-[30px] shrink-0 place-items-center rounded-[8px] text-white [&.bg-muted0]:bg-[#8e8e93] [&.bg-transparent]:bg-destructive/10 [&.bg-muted]:bg-secondary [&.bg-muted]:!text-muted-foreground [&.text-emerald-600]:bg-primary/10 [&.text-emerald-600]:!text-primary ${iconBg}`}
      >
        <Icon className="size-[17px] stroke-[2.1]" />
      </div>
      <div className="flex min-w-0 flex-col">
        <span className={`break-words text-[16px] font-normal leading-tight tracking-[-0.012em] ${titleClass || 'text-foreground'}`}>{title}</span>
        {description && <span className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{description}</span>}
      </div>
    </div>
    {/* On narrow phones the value wraps or truncates first, so it never runs into the title (360 px). */}
    <div className="flex min-w-0 shrink-[3] items-center justify-end gap-1.5">
      {value && <span className="min-w-0 text-[15px] text-muted-foreground">{value}</span>}
      {children}
      {onClick && <ChevronRight className="size-[17px] text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" strokeWidth={2.4} />}
    </div>
  </div>
);
