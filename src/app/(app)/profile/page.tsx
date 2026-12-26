import { requireUser } from "@/lib/auth";
import { profileAction, logoutAction } from "@/app/actions";
import { ActionForm, Submit } from "@/components/forms";
import { Card, Field, PageTitle, inputCls } from "@/components/ui";
import { ForgetDeviceOnSubmit } from "@/components/push";
import { InstallCard } from "@/components/install";

export default async function ProfilePage() {
  const user = await requireUser();
  return (
    <>
      <PageTitle sub={user.email}>Profile</PageTitle>
      <Card>
        <ActionForm action={profileAction} reset={false}>
          <Field label="Name"><input name="name" required defaultValue={user.name} className={inputCls} /></Field>
          <Field label="WhatsApp number"><input name="phone" type="tel" autoComplete="tel" defaultValue={user.phone} className={inputCls} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="email_notifications" defaultChecked={user.email_notifications} /> Email me reminders too</label>
          <Submit>Save</Submit>
        </ActionForm>
      </Card>
      <Card title="Install the app" className="mt-4"><InstallCard /></Card>
      <ForgetDeviceOnSubmit><form action={logoutAction} className="mt-4"><Submit variant="plain" className="w-full">Log out</Submit></form></ForgetDeviceOnSubmit>
    </>
  );
}
