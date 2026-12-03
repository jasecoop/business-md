import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowUpRight, LogOut, UserPlus, X } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  api,
  initials,
  signOutUrl,
  SignedOut,
  type Account as AccountData,
  type Business,
  type Member,
  type Role,
} from "./api";

const roleLabel: Record<Role, string> = { admin: "Admin", member: "Member" };
const roleHelp: Record<Role, string> = {
  admin: "Publishes knowledge and manages people",
  member: "Uses the company's shared tools",
};
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong. Retry.";

export function Account() {
  const [account, setAccount] = useState<AccountData | null>(null);
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [failure, setFailure] = useState<{
    text: string;
    signedOut: boolean;
  }>();
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([api.account(), api.businesses()])
      .then(([a, b]) => {
        if (!live) return;
        setAccount(a);
        setBusinesses(b);
        const requested = new URLSearchParams(location.search).get("company");
        const admin = b.filter((c) => c.role === "admin");
        setOpen(
          admin.find((c) => c.id === requested)?.id ??
            (admin.length === 1 ? admin[0].id : null),
        );
      })
      .catch((e) => {
        if (live)
          setFailure({ text: message(e), signedOut: e instanceof SignedOut });
      });
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="flex h-14 items-center justify-between gap-4 border-b px-4 sm:px-6">
        <a
          href="/stations.html"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <ArrowLeft data-icon="inline-start" />
          Company stations
        </a>
        <a
          href={signOutUrl}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <LogOut data-icon="inline-start" />
          Sign out
        </a>
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-10 px-4 pt-10 pb-24 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">
          Account
        </h1>
        {failure ? (
          <SignInNeeded {...failure} />
        ) : (
          <>
            <Profile account={account} onSaved={setAccount} />
            <Separator />
            <Businesses
              businesses={businesses}
              open={open}
              onToggle={(id) => setOpen((o) => (o === id ? null : id))}
            />
          </>
        )}
      </main>
    </div>
  );
}

function SignInNeeded({
  text,
  signedOut,
}: {
  text: string;
  signedOut: boolean;
}) {
  return (
    <section className="flex flex-col items-start gap-4" aria-live="polite">
      <p className="max-w-prose text-muted-foreground">
        {signedOut
          ? "Sign in with your company identity to manage your account and businesses."
          : text}
      </p>
      <div className="flex gap-2">
        <Button onClick={() => location.reload()}>
          {signedOut ? "Sign in" : "Retry"}
        </Button>
      </div>
    </section>
  );
}

function Profile({
  account,
  onSaved,
}: {
  account: AccountData | null;
  onSaved: (a: AccountData) => void;
}) {
  const id = useId();
  const [name, setName] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState("");
  const value = name ?? account?.displayName ?? "";
  const dirty = account !== null && value.trim() !== account.displayName;

  async function save(event: FormEvent) {
    event.preventDefault();
    setState("saving");
    setError("");
    try {
      const next = await api.saveName(value);
      onSaved(next);
      setName(null);
      setState("saved");
    } catch (e) {
      setError(message(e));
      setState("idle");
    }
  }

  return (
    <section aria-labelledby={id + "-h"} className="flex flex-col gap-6">
      <div className="flex items-center gap-4">
        <Avatar className="size-12">
          <AvatarFallback className="text-base font-medium">
            {account ? initials(account.displayName, account.email) : ""}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <h2 id={id + "-h"} className="truncate font-medium">
            {account ? (
              account.displayName || account.email
            ) : (
              <Skeleton className="h-5 w-40" />
            )}
          </h2>
          <p className="truncate text-sm text-muted-foreground">
            {account ? (
              <>Signed in as {account.email}</>
            ) : (
              <Skeleton className="mt-1 h-4 w-56" />
            )}
          </p>
        </div>
      </div>
      <form onSubmit={save} className="flex max-w-md flex-col gap-3">
        <Field data-invalid={error ? true : undefined}>
          <FieldLabel htmlFor={id + "-name"}>Display name</FieldLabel>
          <Input
            id={id + "-name"}
            maxLength={100}
            autoComplete="nickname"
            value={value}
            disabled={!account}
            aria-invalid={error ? true : undefined}
            onChange={(e) => {
              setName(e.target.value);
              setState("idle");
            }}
          />
          <FieldDescription>
            Teammates see this name next to your work and in member lists.
          </FieldDescription>
          {error && <FieldError>{error}</FieldError>}
        </Field>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={!dirty || state === "saving"}>
            {state === "saving" ? "Saving…" : "Save name"}
          </Button>
          <span role="status" className="text-sm text-muted-foreground">
            {state === "saved" && !dirty ? "Saved" : ""}
          </span>
        </div>
      </form>
    </section>
  );
}

function Businesses({
  businesses,
  open,
  onToggle,
}: {
  businesses: Business[] | null;
  open: string | null;
  onToggle: (id: string) => void;
}) {
  return (
    <section aria-labelledby="businesses-h" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="businesses-h" className="text-lg font-semibold tracking-tight">
          Businesses
        </h2>
        <p className="text-sm text-muted-foreground">
          The owner of a business is its first admin. Admins can add people and
          choose what they can do.
        </p>
      </div>
      {businesses === null ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : businesses.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          You don’t belong to a business yet. Create one from{" "}
          <a className="underline underline-offset-4" href="/stations.html">
            Company stations
          </a>
          , or ask an admin to add your email.
        </p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {businesses.map((b) => (
            <BusinessRow
              key={b.id}
              business={b}
              expanded={open === b.id}
              onToggle={() => onToggle(b.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function BusinessRow({
  business,
  expanded,
  onToggle,
}: {
  business: Business;
  expanded: boolean;
  onToggle: () => void;
}) {
  const panel = useId();
  const admin = business.role === "admin";
  const href =
    business.role === "member"
      ? "/team-tools.html?station=" + encodeURIComponent(business.id)
      : "/?company=" + encodeURIComponent(business.id);
  return (
    <li>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <div className="flex min-w-56 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium break-words">{business.name}</span>
            <Badge variant={admin ? "secondary" : "outline"}>
              {business.owned ? "Owner" : roleLabel[business.role]}
            </Badge>
          </div>
          {admin && business.revision === "empty" && (
            <span className="text-xs text-muted-foreground">
              Awaiting first Markdown sync
            </span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-1">
          {admin && (
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={expanded}
              aria-controls={panel}
              onClick={onToggle}
            >
              {expanded ? "Hide people" : "People"}
            </Button>
          )}
          <a
            href={href}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Open
            <ArrowUpRight data-icon="inline-end" />
          </a>
        </div>
      </div>
      {admin && expanded && (
        <div id={panel} className="border-t bg-muted/40 px-4 py-4">
          <People company={business} />
        </div>
      )}
    </li>
  );
}

function People({ company }: { company: Business }) {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api
      .members(company.id)
      .then((r) => live && setMembers(r.members))
      .catch((e) => live && setError(message(e)));
    return () => {
      live = false;
    };
  }, [company.id]);

  const run = useCallback(
    async (key: string, action: () => Promise<{ members: Member[] }>) => {
      setBusy(key);
      setError("");
      try {
        setMembers((await action()).members);
        return true;
      } catch (e) {
        setError(message(e));
        return false;
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  return (
    <div className="flex flex-col gap-4">
      <Invite
        company={company}
        busy={busy === "invite"}
        onInvite={(email, role) =>
          run("invite", () => api.invite(company.id, email, role))
        }
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {members === null ? (
        !error && <Skeleton className="h-12" />
      ) : (
        <ul
          className="flex flex-col gap-1"
          aria-label={`People in ${company.name}`}
        >
          {members.map((m) => (
            <MemberRow
              key={m.id}
              member={m}
              company={company.name}
              busy={busy === m.id}
              onRole={(role) =>
                run(m.id, () => api.setRole(company.id, m.id, role))
              }
              onRemove={() => run(m.id, () => api.remove(company.id, m.id))}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function RoleSelect({
  value,
  onChange,
  disabled,
  label,
}: {
  value: Role;
  onChange: (r: Role) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => v && onChange(v as Role)}
      disabled={disabled}
      items={roleLabel}
    >
      <SelectTrigger size="sm" aria-label={label} className="w-28">
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="end">
        {(["admin", "member"] as const).map((r) => (
          <SelectItem key={r} value={r}>
            <span className="flex flex-col">
              <span>{roleLabel[r]}</span>
              <span className="text-xs text-muted-foreground">
                {roleHelp[r]}
              </span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Invite({
  company,
  busy,
  onInvite,
}: {
  company: Business;
  busy: boolean;
  onInvite: (email: string, role: Role) => Promise<boolean>;
}) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onInvite(email, role)) setEmail("");
      }}
    >
      <Field>
        <FieldLabel htmlFor={id}>Add someone to {company.name}</FieldLabel>
        <div className="flex flex-wrap gap-2">
          <Input
            id={id}
            type="email"
            required
            autoComplete="off"
            placeholder="name@company.com"
            className="min-w-0 flex-1 basis-56 bg-background"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <RoleSelect
            value={role}
            onChange={setRole}
            label="Role for new person"
          />
          <Button type="submit" disabled={busy}>
            <UserPlus data-icon="inline-start" />
            {busy ? "Adding…" : "Add"}
          </Button>
        </div>
        <FieldDescription>
          They get access the first time they sign in with this email.
        </FieldDescription>
      </Field>
    </form>
  );
}

function MemberRow({
  member,
  company,
  busy,
  onRole,
  onRemove,
}: {
  member: Member;
  company: string;
  busy: boolean;
  onRole: (r: Role) => void;
  onRemove: () => void;
}) {
  const who = member.displayName || member.email;
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-lg px-2 py-2 hover:bg-background">
      <Avatar className="size-8">
        <AvatarFallback className="text-xs">
          {initials(member.displayName, member.email)}
        </AvatarFallback>
      </Avatar>
      <div className="flex min-w-44 flex-1 flex-col">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
          <span className="break-all">{who}</span>
          {member.you && <span className="text-muted-foreground">(you)</span>}
          {member.pending && <Badge variant="outline">Invited</Badge>}
        </span>
        {member.displayName && (
          <span className="text-xs break-all text-muted-foreground">
            {member.email}
          </span>
        )}
      </div>
      <div className="ml-auto flex items-center gap-1">
        {member.owner ? (
          <span className="w-28 px-2.5 text-sm text-muted-foreground">
            Owner
          </span>
        ) : (
          <RoleSelect
            value={member.role}
            onChange={onRole}
            disabled={busy}
            label={`Role for ${who}`}
          />
        )}
        {member.owner ? (
          <span className="size-7" aria-hidden />
        ) : (
          <AlertDialog>
            <AlertDialogTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={busy}
                  aria-label={`Remove ${who}`}
                />
              }
            >
              <X />
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remove {who}?</AlertDialogTitle>
                <AlertDialogDescription>
                  {member.pending
                    ? `Their invitation to ${company} is withdrawn.`
                    : `They lose access to ${company} and its shared tools straight away. Their own tool sign-ins for this company are disconnected.`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={onRemove}>
                  Remove
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
    </li>
  );
}
