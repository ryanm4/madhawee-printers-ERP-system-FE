"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import PageTitleWithBreadcrumb from "@/components/shared/page-title-with-breadcrumb";
import { RecordViewSkeleton } from "@/components/shared/page-skeletons";
import { appToast } from "@/lib/toast-utils";
import { getErrorMessage } from "@/lib/error-utils";
import { getUser } from "@/lib/auth";
import { MRN, mrnApi } from "@/modules/mrn/api";
import { MRNForm } from "../../_components/mrn-form";

function EditMRN() {
  const router = useRouter();
  const id = useParams().id as string;
  const [mrn, setMrn] = useState<MRN | null>(null);

  useEffect(() => {
    mrnApi
      .getById(id)
      .then((res) => {
        if (res.data.status !== "PENDING") {
          appToast.error("This MRN has already been issued and can't be changed");
          return router.push(`/material-requisition/${id}`);
        }
        setMrn(res.data);
      })
      .catch((error) => {
        appToast.error(getErrorMessage(error, "Failed to load MRN"));
        router.push("/material-requisition");
      });
  }, [id, router]);

  return (
    <div className="mt-3 flex flex-1 flex-col gap-4 p-[24px] pt-0">
      <PageTitleWithBreadcrumb
        title="Edit Material Requisition Note (MRN)"
        breadcrumbs={[
          { title: "Dashboard", href: "/dashboard" },
          { title: "Material Requisition", href: "/material-requisition" },
        ]}
      />
      {!mrn ? (
        <RecordViewSkeleton />
      ) : (
        <MRNForm
          mrnNo={mrn.mrn_no}
          submitLabel="Save Changes"
          initial={{
            mrn_date: new Date(`${mrn.mrn_date}T00:00:00`),
            remarks: mrn.remarks ?? "",
            items: mrn.items.map((i) => ({ item_id: String(i.item_id), quantity: Number(i.quantity) })),
          }}
          onSubmit={async (payload) => {
            try {
              await mrnApi.update(id, { ...payload, updated_by: getUser()?.name || "User" });
              appToast.success("MRN updated");
              router.push(`/material-requisition/${id}`);
            } catch (error) {
              appToast.error(getErrorMessage(error, "Failed to update MRN"));
            }
          }}
        />
      )}
    </div>
  );
}

export default EditMRN;
