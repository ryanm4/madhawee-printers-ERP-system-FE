"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, Eye, MoreHorizontal, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AlertDeleteDialog } from "@/components/shared/delete_popup";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getPermissions, getUser } from "@/lib/auth";
import { getErrorMessage } from "@/lib/error-utils";
import { RoleApi, refreshSession, type PermissionCatalog, type Role, type RoleInput } from "@/modules/roles/api";
import { ListsError } from "./option-list-editor";
import { PanelSkeleton, SettingsSection } from "./settings-section";

const ACTIONS = ["view", "create", "edit", "approve"] as const;
const ACTION_LABEL: Record<string, string> = { view: "View", create: "Create", edit: "Edit & delete", approve: "Approve" };

/** The role being edited: an existing one (id), a new one, or Super Admin shown read-only. */
type Draft = RoleInput & { id?: string; builtIn?: boolean; readOnly?: boolean };

const blank: Draft = { name: "", description: null, permissions: [] };

/**
 * Settings → Roles. A role is a named set of permissions; everyone holding it gets the same
 * access, so editing it changes everyone at once. The built-in roles can be changed (and reset);
 * Super Admin always has everything. Duplicating a role is the quick way to a custom one.
 */
export function RolesSection() {
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [catalog, setCatalog] = useState<PermissionCatalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<Role | null>(null);
  const myRole = (getUser()?.user_role ?? "").toUpperCase().trim();

  const load = useCallback(async () => {
    try {
      const [list, cat] = await Promise.all([RoleApi.list(), RoleApi.catalog()]);
      setRoles(list);
      setCatalog(cat);
      setError(null);
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't load roles"));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** After a change: reload, and pick up the change to your own role straight away. */
  const changed = async (message: string) => {
    toast.success(message);
    await load();
    await refreshSession().catch(() => undefined);
  };

  const run = async (work: () => Promise<unknown>, success: string, failure: string) => {
    try {
      await work();
      await changed(success);
    } catch (err) {
      toast.error(getErrorMessage(err, failure));
    }
  };

  const open = (role: Role, as: "edit" | "view" | "copy") =>
    setDraft({
      id: as === "edit" ? role.id : undefined,
      builtIn: as === "edit" && role.builtIn,
      name: as === "copy" ? `Copy of ${role.name}` : role.name,
      description: role.description,
      permissions: role.permissions,
      readOnly: as === "view",
    });

  if (error) return <ListsError message={error} onRetry={load} />;

  return (
    <SettingsSection
      title="Roles"
      description="A role is what someone can do. Everyone with a role gets the same access, so changing a role changes it for all of them. Give each person their role on the Users screen."
      action={
        <Button onClick={() => setDraft(blank)} disabled={!catalog}>
          <Plus /> New role
        </Button>
      }
    >
      {roles === null ? (
        <PanelSkeleton rows={6} />
      ) : (
        <div className="rounded-lg border border-[#E4E8F0] bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Role</TableHead>
                <TableHead className="text-right">Users</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {roles.map((role) => (
                <TableRow key={role.id}>
                  <TableCell className="whitespace-normal">
                    <button
                      type="button"
                      className="font-medium text-[#14213D] hover:underline"
                      onClick={() => open(role, role.editable ? "edit" : "view")}
                    >
                      {role.name}
                    </button>
                    {role.builtIn && (
                      <Badge variant="secondary" className="ml-2">{role.customized ? "Built-in, changed" : "Built-in"}</Badge>
                    )}
                    {role.id === myRole && <Badge variant="outline" className="ml-2">Your role</Badge>}
                    {role.description && <div className="text-sm text-[#4B5567]">{role.description}</div>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{role.userCount}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="size-8 p-0" aria-label={`Actions for ${role.name}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {role.editable ? (
                          <DropdownMenuItem onClick={() => open(role, "edit")}>
                            <Pencil /> Edit
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => open(role, "view")}>
                            <Eye /> See what it can do
                          </DropdownMenuItem>
                        )}
                        {role.customized && (
                          <DropdownMenuItem
                            onClick={() => run(() => RoleApi.reset(role.id), "Role reset to its standard permissions", "Couldn't reset the role")}
                          >
                            <RotateCcw /> Reset to standard
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => open(role, "copy")}>
                          <Copy /> Duplicate
                        </DropdownMenuItem>
                        {!role.builtIn && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" disabled={role.userCount > 0} onClick={() => setDeleting(role)}>
                              <Trash2 /> {role.userCount > 0 ? "Delete (move its users first)" : "Delete"}
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {draft && catalog && (
        <RoleEditor
          key={draft.id ?? draft.name}
          draft={draft}
          catalog={catalog}
          isMine={draft.id === myRole}
          onClose={() => setDraft(null)}
          onSaved={async (message) => {
            setDraft(null);
            await changed(message);
          }}
        />
      )}

      <AlertDeleteDialog
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        handleSubmit={() => {
          const role = deleting;
          setDeleting(null);
          if (role) run(() => RoleApi.delete(role.id), "Role deleted", "Couldn't delete the role");
        }}
      />
    </SettingsSection>
  );
}

function RoleEditor({
  draft,
  catalog,
  isMine,
  onClose,
  onSaved,
}: {
  draft: Draft;
  catalog: PermissionCatalog;
  isMine: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [name, setName] = useState(draft.name);
  const [description, setDescription] = useState(draft.description ?? "");
  const [ticked, setTicked] = useState(() => new Set(draft.permissions));
  const [saving, setSaving] = useState(false);
  const [confirmLoss, setConfirmLoss] = useState<string[] | null>(null);
  const readOnly = Boolean(draft.readOnly);
  // Nobody grants what they don't hold themselves (the backend checks this too).
  const mine = new Set(getPermissions());

  const toggle = (key: string, on: boolean) =>
    setTicked((prev) => {
      const next = new Set(prev);
      const [module, action] = key.split(".");
      const isModule = catalog.modules.some((m) => m.key === module);
      if (on) {
        next.add(key);
        // Doing anything with a module means being able to open it.
        if (isModule && action !== "view") next.add(`${module}.view`);
      } else {
        next.delete(key);
        // Without view the rest of the row means nothing.
        if (isModule && action === "view") for (const a of ACTIONS) next.delete(`${module}.${a}`);
      }
      return next;
    });

  const save = async () => {
    setSaving(true);
    try {
      const input: RoleInput = { name: name.trim(), description: description.trim() || null, permissions: [...ticked] };
      if (draft.id) await RoleApi.update(draft.id, input);
      else await RoleApi.create(input);
      onSaved(draft.id ? "Role saved" : "Role created");
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't save the role"));
    } finally {
      setSaving(false);
    }
  };

  const submit = () => {
    if (!name.trim()) return toast.error("Give the role a name");
    // Warn before someone takes access away from themselves.
    const lost = isMine ? draft.permissions.filter((p) => !ticked.has(p)) : [];
    if (lost.length > 0) return setConfirmLoss(lost);
    save();
  };

  const labelOf = (key: string) => {
    const [module, action] = key.split(".");
    const m = catalog.modules.find((x) => x.key === module);
    return m ? `${m.label}: ${ACTION_LABEL[action] ?? action}` : catalog.extras.find((x) => x.key === key)?.label ?? key;
  };

  return (
    <Sheet open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>{readOnly ? draft.name : draft.id ? `Edit ${draft.name}` : "New role"}</SheetTitle>
          <SheetDescription>
            {readOnly
              ? "Super Admin always has everything, so nobody can be locked out."
              : draft.builtIn
                ? "Reset to standard brings back the original permissions."
                : "Tick what people with this role can do. You can only grant what your own role has."}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-6 px-4">
          {isMine && !readOnly && (
            <Alert>
              <AlertTitle>You have this role</AlertTitle>
              <AlertDescription>Anything you untick is taken away from you too, as soon as you save.</AlertDescription>
            </Alert>
          )}

          {!readOnly && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="role-name">Name</FieldLabel>
                {/* A built-in role keeps its name, so everyone still knows what Store Keeper means. */}
                <Input
                  id="role-name"
                  value={name}
                  maxLength={60}
                  disabled={draft.builtIn}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Sales Assistant"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="role-description">Description</FieldLabel>
                <Input
                  id="role-description"
                  value={description}
                  maxLength={300}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional"
                />
              </Field>
            </div>
          )}

          <div className="rounded-lg border border-[#E4E8F0]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Module</TableHead>
                  {ACTIONS.map((a) => (
                    <TableHead key={a} className="text-center">{ACTION_LABEL[a]}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {catalog.modules.map((m) => (
                  <TableRow key={m.key}>
                    <TableCell>{m.label}</TableCell>
                    {ACTIONS.map((a) => {
                      const key = `${m.key}.${a}`;
                      if (!m.actions.includes(a)) {
                        return <TableCell key={a} className="text-center text-[#9AA3B2]">–</TableCell>;
                      }
                      return (
                        <TableCell key={a} className="text-center">
                          <Checkbox
                            checked={ticked.has(key)}
                            disabled={readOnly || (!mine.has(key) && !ticked.has(key))}
                            onCheckedChange={(on) => toggle(key, on === true)}
                            aria-label={`${m.label}: ${ACTION_LABEL[a]}`}
                          />
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <Field>
            <FieldLabel>Also allowed</FieldLabel>
            <FieldDescription>View opens the screen; Edit &amp; delete covers changing and removing records.</FieldDescription>
            <div className="grid gap-3 pt-2 sm:grid-cols-2">
              {catalog.extras.map((x) => (
                <label key={x.key} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={ticked.has(x.key)}
                    disabled={readOnly || (!mine.has(x.key) && !ticked.has(x.key))}
                    onCheckedChange={(on) => toggle(x.key, on === true)}
                  />
                  {x.label}
                </label>
              ))}
            </div>
          </Field>
        </div>

        <SheetFooter>
          {readOnly ? (
            <Button variant="outline" onClick={onClose}>Close</Button>
          ) : (
            <>
              <Button onClick={submit} disabled={saving}>{draft.id ? "Save role" : "Create role"}</Button>
              <Button variant="outline" onClick={onClose}>Cancel</Button>
            </>
          )}
        </SheetFooter>
      </SheetContent>

      <AlertDialog open={confirmLoss !== null} onOpenChange={(isOpen) => !isOpen && setConfirmLoss(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove your own access?</AlertDialogTitle>
            <AlertDialogDescription>
              You have this role, so saving takes these away from you as well: {confirmLoss?.map(labelOf).join(", ")}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my access</AlertDialogCancel>
            <AlertDialogAction onClick={save}>Save anyway</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}
