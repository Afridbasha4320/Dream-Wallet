import { useState } from "react";
import { SettingsGroup, SettingsRow } from "@/components/SettingsUI";
import { Mail, ChevronRight, AlertTriangle, MessageSquare, Headphones } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/lib/i18n";

export function ContactSupport() {
  return (
    <div className="stagger animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <div className="flex flex-col items-center px-4 pb-7 pt-3 text-center">
        <span aria-hidden className="mb-4 grid size-14 place-items-center rounded-[16px] bg-[#30b0c7] text-white">
          <Headphones className="size-7" />
        </span>
        <h2 className="font-display text-[22px] font-semibold tracking-tight text-foreground">{t("Need help with Dream Pocket?")}</h2>
        <p className="mt-1.5 text-[15px] text-muted-foreground">{t("Our support team is here for you.")}</p>
      </div>

      <SettingsGroup>
        <SettingsRow
          icon={Mail}
          iconBg="bg-blue-500"
          title={t("Email Support")}
          onClick={() => window.location.href = "mailto:snsnarayanac@gmail.com"}
        />
      </SettingsGroup>
    </div>
  );
}

export function ReportProblem() {
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  
  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <div className="surface p-5 sm:p-7">
        <div className="mb-6 flex items-center gap-3.5">
          <div className="pop-in grid size-11 place-items-center rounded-[12px] bg-[#ff9500] text-white">
            <AlertTriangle className="size-[21px]" strokeWidth={2.1} />
          </div>
          <div>
            <h2 className="font-display text-[19px] font-semibold tracking-tight text-foreground">{t("Report a Problem")}</h2>
          </div>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); alert(t("Report submitted successfully.")); setTitle(""); setDesc(""); }} className="space-y-4">
          <div className="space-y-2">
            <label className="ml-1 text-[13px] font-medium text-muted-foreground">{t("Problem Title")}</label>
            <Input 
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="border-0 bg-secondary/60 shadow-none transition-[background-color,box-shadow] duration-200 placeholder:text-muted-foreground hover:bg-secondary/80 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:shadow-[0_0_0_1px_var(--primary)] dark:bg-white/5 h-12 rounded-xl px-4 text-[16px] md:text-[15px]"
              placeholder={t("Brief summary of the issue")}
              required
            />
          </div>
          <div className="space-y-2">
            <label className="ml-1 text-[13px] font-medium text-muted-foreground">{t("Description")}</label>
            <Textarea 
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              className="border-0 bg-secondary/60 shadow-none transition-[background-color,box-shadow] duration-200 placeholder:text-muted-foreground hover:bg-secondary/80 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:shadow-[0_0_0_1px_var(--primary)] dark:bg-white/5 min-h-[130px] rounded-xl px-4 py-3 text-[16px] md:text-[15px] resize-none"
              placeholder={t("Please provide details about what went wrong...")}
              required
            />
          </div>
          <Button type="submit" className="mt-6 h-12 w-full rounded-full bg-primary text-[16px] font-semibold text-primary-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-primary/90 hover:shadow-none hover:brightness-100 active:scale-[0.98]">
            {t("Submit Report")}
          </Button>
        </form>
      </div>
    </div>
  );
}

export function SendFeedback() {
  const [desc, setDesc] = useState("");
  
  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <div className="surface p-5 sm:p-7">
        <div className="mb-6 flex items-center gap-3.5">
          <div className="pop-in grid size-11 place-items-center rounded-[12px] bg-primary text-primary-foreground">
            <MessageSquare className="size-[21px]" strokeWidth={2.1} />
          </div>
          <div>
            <h2 className="font-display text-[19px] font-semibold tracking-tight text-foreground">{t("Send Feedback")}</h2>
          </div>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); alert(t("Feedback sent! Thank you.")); setDesc(""); }} className="space-y-4">
          <div className="space-y-2">
            <label className="ml-1 text-[13px] font-medium text-muted-foreground">{t("Tell us what you think...")}</label>
            <Textarea 
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              className="border-0 bg-secondary/60 shadow-none transition-[background-color,box-shadow] duration-200 placeholder:text-muted-foreground hover:bg-secondary/80 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:shadow-[0_0_0_1px_var(--primary)] dark:bg-white/5 min-h-[160px] rounded-xl px-4 py-3 text-[16px] md:text-[15px] resize-none"
              placeholder={t("I love the app, but it would be great if...")}
              required
            />
          </div>
          <Button type="submit" className="mt-6 h-12 w-full rounded-full bg-primary text-[16px] font-semibold text-primary-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-primary/90 hover:shadow-none hover:brightness-100 active:scale-[0.98]">
            {t("Send Feedback")}
          </Button>
        </form>
      </div>
    </div>
  );
}
