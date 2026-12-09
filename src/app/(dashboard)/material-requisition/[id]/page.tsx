"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Edit } from "lucide-react";
import PageTitleWithBreadcrumb from "@/components/shared/page-title-with-breadcrumb";
import { RecordViewSkeleton } from "@/components/shared/page-skeletons";
import { Button } from "@/components/ui/button";
import { appToast } from "@/lib/toast-utils";
import { getErrorMessage } from "@/lib/error-utils";
import { usePermissions } from "@/hooks/use-permissions";
import { MRN, mrnApi } from "@/modules/mrn/api";
import {
  Detail,
  DetailGrid,
  ViewHeader,
  ViewSection,
  ViewTable,
  formatViewDate,
} from "@/components/shared/record-view";

function ViewMRN() {
  const router = useRouter();
  const id = useParams().id as string;
  const { canManageMRN } = usePermissions();
  const [mrn, setMrn] = useState<MRN | null>(null);

  useEffect(() => {
    mrnApi
      .getById(id)
      .then((res) => setMrn(res.data))
      .catch((error) => {
        appToast.error(getErrorMessage(error, "Failed to load MRN"));
        router.push("/material-requisition");
      });
  }, [id, router]);

  return (
    <div className="mt-3 flex flex-1 flex-col gap-5 p-4 pt-0 sm:p-6 sm:pt-0">
      <PageTitleWithBreadcrumb
        title="View Material Requisition Note (MRN)"
        breadcrumbs={[
          { title: "Dashboard", href: "/dashboard" },
          { title: "Material Requisition", href: "/material-requisition" },
        ]}
      />

      <ViewHeader
        title={mrn?.mrn_no}
        status={mrn?.status}
        statusType="INVENTORY"
        subtitle={mrn && `Requested ${formatViewDate(mrn.mrn_date)}`}
        actions={
          <>
            <Button variant="outline" type="button" onClick={() => router.push("/material-requisition")}>
              Back to List
            </Button>
            {canManageMRN && mrn?.status === "PENDING" && (
              <Button type="button" onClick={() => router.push(`/material-requisition/${id}/edit`)}>
                <Edit className="h-4 w-4" /> Edit MRN
              </Button>
            )}
          </>
        }
      />
      {!mrn && <RecordViewSkeleton />}

      {mrn && (
        <>
          <ViewSection title="Basic information">
            <DetailGrid columns={2}>
              <Detail label="MRN no" value={mrn.mrn_no} />
              <Detail label="Date" value={formatViewDate(mrn.mrn_date)} />
              <Detail label="Issue note" value={mrn.issue_note_id ? `Issue note ${mrn.issue_note_id}` : null} />
              <Detail label="Created by" value={mrn.created_by} />
              <Detail label="Remarks" value={mrn.remarks} className="col-span-2" />
            </DetailGrid>
          </ViewSection>

          <ViewSection title={`Items requested (${mrn.items.length})`}>
            <ViewTable
              rows={mrn.items}
              rowKey={(item, i) => item.id ?? i}
              columns={[
                { header: "Item name", cell: (item) => <span className="font-medium">{item.item_name}</span> },
                { header: "Unit", muted: true, cell: (item) => item.unit_of_measure || "Not set" },
                { header: "Quantity", align: "right", cell: (item) => Number(item.quantity).toLocaleString() },
              ]}
            />
          </ViewSection>
        </>
      )}
    </div>
  );
}

export default ViewMRN;
