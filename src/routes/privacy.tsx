import { createFileRoute } from "@tanstack/react-router";
import { t } from "@/lib/i18n";
import { LegalDoc } from "@/components/legal/LegalDoc";
import { PRIVACY } from "@/components/legal/legalContent";

export const Route = createFileRoute("/privacy")({
  component: () => <LegalDoc title={t("Privacy Policy")} sections={PRIVACY} />,
});
