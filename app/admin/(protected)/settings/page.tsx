import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getDistributionCreditBalance } from "@/lib/distribution/credits";
import { PlatformSettingsForm } from "../../PlatformSettingsForm";
import { DistributionCredits } from "@/components/DistributionCredits";

export const revalidate = 0;

export default async function AdminSettingsPage() {
  const supabase = await createClient();
  const settings = await getPlatformSettings(supabase);
  const creditBalance = await getDistributionCreditBalance(createAdminClient());

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:px-8">
      <Link href="/admin" className="mb-4 inline-block text-sm text-muted hover:text-paper">
        ← Dashboard
      </Link>
      <h1 className="mb-6 text-xl font-bold">Settings</h1>
      <PlatformSettingsForm
        dropCommissionBps={settings.dropCommissionBps}
        giftCommissionBps={settings.giftCommissionBps}
        merchCommissionBps={settings.merchCommissionBps}
        showCommissionBps={settings.showCommissionBps}
        paystackEnabled={settings.paystackEnabled}
        monipayEnabled={settings.monipayEnabled}
        squadEnabled={settings.squadEnabled}
        ngnPerUsd={settings.ngnPerUsd}
        rightsHolderName={settings.rightsHolderName}
      />
      <DistributionCredits balance={creditBalance} ngnPerUsd={settings.ngnPerUsd} />
    </main>
  );
}
