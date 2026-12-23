import type { Metadata } from "next";
import { I18nProvider } from "@/components/i18n/i18n-provider";
import { AccessDenied } from "@/components/shared/access-denied";
import { requireArea } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Rescue Team Console" };

export default async function RescueLayout({
  children,
}: LayoutProps<"/rescue">) {
  const auth = await requireArea("rescue", "/rescue");
  // Staff screens stay in English whatever language the citizen app uses.
  if (!auth.ok)
    return (
      <I18nProvider locale="en">
        <AccessDenied area="rescue team console" role={auth.session.role} />
      </I18nProvider>
    );
  return <I18nProvider locale="en">{children}</I18nProvider>;
}
