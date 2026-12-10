"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ColumnDef } from "@tanstack/react-table";
import { Eye, MoreHorizontal, PencilIcon, PlusIcon, Search, TrashIcon } from "lucide-react";
import PageTitleWithBreadcrumb from "@/components/shared/page-title-with-breadcrumb";
import { TableSkeleton } from "@/components/shared/page-skeletons";
import { EmptyState } from "@/components/shared/empty-page";
import { DeleteConfirmationDialog } from "@/components/shared/delete-confirmation-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatViewDate } from "@/components/shared/record-view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { appToast } from "@/lib/toast-utils";
import { getErrorMessage } from "@/lib/error-utils";
import { usePermissions } from "@/hooks/use-permissions";
import { useSessionStorage } from "@/hooks/use-session-storage";
import { MRN, mrnApi } from "@/modules/mrn/api";
import { DataTable } from "../grn/_components/grn_table";

function MRNList() {
  const router = useRouter();
  const { canManageMRN, canCreateMRN } = usePermissions();
  const [data, setData] = useState<MRN[] | null>(null);
  const [search, setSearch] = useSessionStorage("mrn-search", "");
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const load = () =>
    mrnApi
      .getAll()
      .then((res) => setData(res.data))
      .catch((error) => {
        setData([]);
        appToast.error(getErrorMessage(error, "Failed to load MRNs"));
      });

  useEffect(() => {
    load();
  }, []);

  const columns = useMemo<ColumnDef<MRN>[]>(
    () => [
      { accessorKey: "mrn_no", header: "MRN No" },
      { accessorKey: "mrn_date", header: "Date", cell: ({ row }) => formatViewDate(row.original.mrn_date) || "-" },
      {
        id: "items",
        header: "Items",
        accessorFn: (m) => m.items.map((i) => i.item_name).join(", "),
        cell: ({ row }) => {
          const names = row.original.items.map((i) => i.item_name);
          return names.length > 2 ? `${names.slice(0, 2).join(", ")} +${names.length - 2} more` : names.join(", ");
        },
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <StatusBadge status={row.original.status} type="INVENTORY" />,
      },
      { accessorKey: "created_by", header: "Created By", cell: ({ row }) => row.original.created_by || "-" },
      {
        id: "actions",
        enableHiding: false,
        cell: ({ row }) => {
          const mrn = row.original;
          const editable = canManageMRN && mrn.status === "PENDING";
          return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-8 w-8 p-0" aria-label="Actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => router.push(`/material-requisition/${mrn.id}`)}>
                  <Eye className="mr-2 h-4 w-4" /> View Details
                </DropdownMenuItem>
                {editable && (
                  <>
                    <DropdownMenuItem onClick={() => router.push(`/material-requisition/${mrn.id}/edit`)}>
                      <PencilIcon className="mr-2 h-4 w-4" /> Edit MRN
                    </DropdownMenuItem>
                    <DropdownMenuItem className="text-destructive" onClick={() => setDeleteId(mrn.id)}>
                      <TrashIcon className="mr-2 h-4 w-4" /> Delete MRN
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
      },
    ],
    [router, canManageMRN]
  );

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      setIsDeleting(true);
      await mrnApi.delete(deleteId);
      appToast.success("MRN deleted");
      load();
    } catch (error) {
      appToast.error(getErrorMessage(error, "Failed to delete MRN"));
    } finally {
      setIsDeleting(false);
      setDeleteId(null);
    }
  };

  return (
    <>
      <div className="mt-3 flex flex-1 flex-col gap-4 p-[24px] pt-0">
        <PageTitleWithBreadcrumb
          title="Material Requisition Notes (MRN)"
          breadcrumbs={[{ title: "Dashboard", href: "/dashboard" }]}
        />
        <div className="flex flex-wrap items-center justify-end gap-3">
          <div className="relative w-full sm:w-[300px]">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Search by MRN No or item"
              className="w-full pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {canCreateMRN && (
            <Button onClick={() => router.push("/material-requisition/create")}>
              <PlusIcon /> Create New MRN
            </Button>
          )}
        </div>
        {data === null ? (
          <TableSkeleton />
        ) : data.length === 0 ? (
          <EmptyState
            title="No MRN Found"
            description="No material requisition notes have been raised yet."
            createLabel={canCreateMRN ? "Create New MRN" : ""}
            createPath={canCreateMRN ? "/material-requisition/create" : ""}
          />
        ) : (
          <DataTable columns={columns} data={data} searchValue={search} />
        )}
      </div>

      <DeleteConfirmationDialog
        open={deleteId !== null}
        onOpenChange={(open) => !open && setDeleteId(null)}
        onConfirm={handleDelete}
        title="Delete MRN"
        description="Are you sure you want to delete this Material Requisition Note? This action cannot be undone."
        loading={isDeleting}
      />
    </>
  );
}

export default MRNList;
