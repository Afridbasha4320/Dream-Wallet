import { createFileRoute } from "@tanstack/react-router";
import { t } from "@/lib/i18n";
import { LegalDoc } from "@/components/legal/LegalDoc";
import { TERMS } from "@/components/legal/legalContent";

export const Route = createFileRoute("/terms")({
  component: () => <LegalDoc title={t("Terms of Service")} sections={TERMS} />,
});
