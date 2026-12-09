"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import PageTitleWithBreadcrumb from "@/components/shared/page-title-with-breadcrumb";
import { appToast } from "@/lib/toast-utils";
import { getErrorMessage } from "@/lib/error-utils";
import { getUser } from "@/lib/auth";
import { mrnApi } from "@/modules/mrn/api";
import { MRNForm } from "../_components/mrn-form";

function CreateMRN() {
  const router = useRouter();
  const [mrnNo, setMrnNo] = useState("Loading...");

  useEffect(() => {
    mrnApi
      .nextNumber()
      .then((res) => setMrnNo(res.data.mrn_no))
      .catch(() => setMrnNo("Given on save"));
  }, []);

  return (
    <div className="mt-3 flex flex-1 flex-col gap-4 p-[24px] pt-0">
      <PageTitleWithBreadcrumb
        title="Create Material Requisition Note (MRN)"
        breadcrumbs={[
          { title: "Dashboard", href: "/dashboard" },
          { title: "Material Requisition", href: "/material-requisition" },
        ]}
      />
      <MRNForm
        mrnNo={mrnNo}
        submitLabel="Create"
        onSubmit={async (payload) => {
          try {
            const res = await mrnApi.create({ ...payload, created_by: getUser()?.name || "User" });
            appToast.success(`MRN ${res.data.mrn_no} created`);
            router.push("/material-requisition");
          } catch (error) {
            appToast.error(getErrorMessage(error, "Failed to create MRN"));
          }
        }}
      />
    </div>
  );
}

export default CreateMRN;
