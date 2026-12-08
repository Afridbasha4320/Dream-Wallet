import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { t, tk } from "@/lib/i18n";

export function FAQ() {
  const faqs = [
    { q: tk("How do I add an expense?"), a: tk("Tap the + button on the Home or Expenses screen, fill out the amount and details, and tap Save.") },
    { q: tk("How do I edit or delete an expense?"), a: tk("Go to the Expenses tab, tap on any expense in the list, and use the Edit or Delete options.") },
    { q: tk("How does Monthly Income work?"), a: tk("You can set your monthly income in the Budget tab. This helps calculate your remaining balance for the month.") },
    { q: tk("How is Remaining calculated?"), a: tk("Remaining = Monthly Income - Total Expenses for the current month.") },
    { q: tk("How does Family Budget work?"), a: tk("You can create or join a Family Budget from the Home screen. Everyone in the family shares the same expenses list.") },
    { q: tk("How do I enable notifications?"), a: tk("Go to Settings > Notifications to customize your daily reminders and budget alerts.") },
    { q: tk("How do I enable App Lock?"), a: tk("Go to Settings > Privacy & Security to set up a PIN or Biometric lock for the app.") },
    { q: tk("How do I change my profile?"), a: tk("Tap on your Profile on the home screen or Settings > Account to update your name and photo.") },
    { q: tk("How do I delete my account?"), a: tk("Go to Settings > Account > Delete Account. This erases your account and everything saved in it, and cannot be undone. Groups you created are deleted for all their members.") }
  ];

  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
      <div className="group-list">
        <Accordion type="single" collapsible className="w-full">
          {faqs.map((faq, index) => (
            <AccordionItem key={index} value={`item-${index}`} className="border-b-0 px-4 shadow-none transition-[background-color] duration-200 [&:not(:first-child)]:shadow-[inset_0_1px_0_var(--border)]">
              <AccordionTrigger className="py-4 text-left text-[16px] font-normal tracking-[-0.012em] text-foreground transition-colors hover:no-underline data-[state=open]:font-medium data-[state=open]:text-primary">
                {t(faq.q)}
              </AccordionTrigger>
              <AccordionContent className="pb-4 text-[15px] leading-relaxed text-muted-foreground">
                {t(faq.a)}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </div>
  );
}
