"use client";

import { getErrorMessage } from "@/lib/error-utils";
import { FormSkeleton } from "@/components/shared/page-skeletons";
import {
  FieldErrors,
  FieldPath,
  useFieldArray,
  useForm,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  CalendarIcon,
  CloudUpload,
  Plus,
  Trash2,
  Edit2,
  X,
  FileArchive,
} from "lucide-react"; // Import icons
import { format } from "date-fns";
import { useState, useRef, useEffect } from "react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { jobTicketSchema } from "@/modules/job-tickets/validation";
import PageTitleWithBreadcrumb from "@/components/shared/page-title-with-breadcrumb";
import { useParams, useRouter } from "next/navigation";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { CUSTOMER } from "@/modules/customer/types";
import { CustomerApi } from "@/modules/customer/api";
import {
  JobTicketStatus,
  PurchaseOrderStatus,
} from "@/config/enum";
import { useOptionList } from "@/hooks/use-option-list";

import { Combobox } from "@/components/shared/combobox";
import {
  PURCHASE_ORDER,
  PURCHASE_ORDER_ID,
  PO_ITEMS,
} from "@/modules/purchase-order/types";
import { purchaseOrderApi } from "@/modules/purchase-order/api";
import { PaperTypeCombobox } from "../../_components/paper-type-combobox";
import { JobTicketPrintDialog, joinDistinct } from "../../_components/job-ticket-print-dialog";
import { jobTicketsApi } from "@/modules/job-tickets/api";
import {
  CREATE_TICKETS,
  JOB_TICKET_DETAIL,
  JobTicketPrintData,
} from "@/modules/job-tickets/types";
import { toast } from "sonner";

import { parseLocalDate, toMySQLDateTime } from "@/hooks/sql-date-time";
import { getUser } from "@/lib/auth";
import { FullPageLoader } from "@/components/shared/loader";
import { RestrictedRouteGuard } from "@/components/shared/restricted-route-guard";
import { usePermissions } from "@/hooks/use-permissions";
import { GET_ALL_INVENTORY } from "@/modules/inventory/types";
import { inventoryApi } from "@/modules/inventory/api";
import { useDispatch } from "react-redux";
import { setInventoryList as setReduxInventoryList } from "@/store/inventory-slice";
import { AppDispatch } from "@/store/store";

type JobTicketFormValues = z.infer<typeof jobTicketSchema>;

const emptyRawMaterial = {
  item_id: undefined,
  material_name: "",
  material_type: "",
  size: "",
  material_description: "",
  quantity: 0,
  status: "",
  remarks: "",
};

function mapRawMaterials(
  materials: unknown
): JobTicketFormValues["paperTypes"][number]["rawMaterials"] {
  if (!Array.isArray(materials)) {
    return [{ ...emptyRawMaterial }];
  }

  const mapped = materials.map((rm: Record<string, unknown>) => ({
    item_id: rm.item_id ? Number(rm.item_id) : undefined,
    material_name: String(rm.material_name ?? ""),
    material_type: String(rm.material_type ?? ""),
    size: String(rm.size ?? ""),
    material_description: String(rm.material_description ?? ""),
    quantity: Number(rm.quantity ?? 0),
    status: String(rm.status ?? ""),
    remarks: String(rm.remarks ?? ""),
  }));

  return mapped.length > 0 ? mapped : [{ ...emptyRawMaterial }];
}

function mapPaperTypesFromTicket(
  jt: JOB_TICKET_DETAIL
): JobTicketFormValues["paperTypes"] {
  const record = jt as Record<string, unknown>;
  const rawList =
    jt.paperCoating ??
    jt.paper_coating ??
    (Array.isArray(record.paperCoatingData) ? record.paperCoatingData : null);

  if (Array.isArray(rawList) && rawList.length > 0) {
    return rawList.map((pt: Record<string, unknown>) => {
      let paperValue = String(pt.paper ?? pt.paper_type ?? "");
      const materials = pt.materials ?? pt.raw_materials;
      
      if (!paperValue && Array.isArray(materials) && materials.length > 0) {
        const mat = materials[0] as Record<string, unknown>;
        if (mat.material_type && mat.material_name) {
          paperValue = `${mat.material_type} ${mat.material_name}`;
        }
      }

      // Filter raw materials to only match this specific paper set's paper type
      const allMaterials = Array.isArray(materials) ? materials : [];
      const filteredMaterials = allMaterials.filter((m: Record<string, unknown>) => {
        if (!paperValue) return true;
        const mKey = `${m.material_type || ""} ${m.material_name || ""}`.trim().toLowerCase();
        const pKey = paperValue.trim().toLowerCase();
        return mKey === pKey;
      });

      return {
        paper: paperValue,
        coating: String(pt.coating ?? ""),
        rawMaterials: mapRawMaterials(filteredMaterials),
      };
    });
  }

  if (jt.paper_type_id || jt.coating) {
    return [
      {
        paper: String(jt.paper_type_id ?? ""),
        coating: String(jt.coating ?? ""),
        rawMaterials: [{ ...emptyRawMaterial }],
      },
    ];
  }

  return [
    {
      paper: "",
      coating: "",
      rawMaterials: [{ ...emptyRawMaterial }],
    },
  ];
}

function getFirstValidationMessage(
  errors: FieldErrors<JobTicketFormValues>
): string {
  const walk = (value: unknown): string | undefined => {
    if (!value || typeof value !== "object") return undefined;
    if (
      "message" in value &&
      typeof (value as { message?: unknown }).message === "string"
    ) {
      return (value as { message: string }).message;
    }
    for (const nested of Object.values(value)) {
      const message = walk(nested);
      if (message) return message;
    }
    return undefined;
  };

  return (
    walk(errors) ??
    "Please complete all required fields (Product Type, Quantity, Paper Type, and Coating)."
  );
}

function EditJobTicket() {
  const { canModifyJobTicket } = usePermissions();
  const router = useRouter();
  const { id } = useParams() as { id: string };
  const [isPageLoading, setIsPageLoading] = useState(false);
  // False until the record has been fetched; until then a skeleton stands in for the form
  const [recordLoaded, setRecordLoaded] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isInitialLoad = useRef(true);
  const [customerData, setCustomerData] = useState<CUSTOMER[]>([]);
  const [purchaseOrderData, setPurchaseOrderData] = useState<PURCHASE_ORDER[]>(
    []
  );
  const [selectedPoDetails, setSelectedPoDetails] =
    useState<PURCHASE_ORDER_ID | null>(null);
  const [fetchingDetails, setFetchingDetails] = useState(false);
  const [user, setUser] = useState<{
    name: string;
    email: string;
    avatar: string;
  } | null>(null);
  const [inventoryList, setInventoryList] = useState<GET_ALL_INVENTORY[]>([]);
  const [inkItems, setInkItems] = useState<{ value: string; label: string }[]>(
    []
  );
  const dispatch = useDispatch<AppDispatch>();
  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [printData, setPrintData] = useState<JobTicketPrintData | null>(null);
  const [ticketStatus, setTicketStatus] = useState<string>(
    JobTicketStatus.CREATED
  );

  const baseDefaultValues: JobTicketFormValues = {
    customer_po: "",
    item: "",
    orderReceivedDate: undefined,
    jobNumber: "",
    jobOpenDate: undefined,
    customer: "",
    jobName: "",
    productType: "",
    quantity: "",
    wastage: "",
    deliveryDate: undefined,
    packingDate: undefined,
    expiryDate: undefined,
    tcNo: "",
    batchRef: "",
    remarks: "",
    addAnotherJob: false,
    oldPlatesQuantity: "",
    oldPlatesStatus: "",
    oldPlatesRemarks: "",
    newPlatesQuantity: "",
    newPlatesStatus: "",
    newPlatesRemarks: "",
    inks: [{ ink: "", quantity: "", status: "", remarks: "" }],
    paperTypes: [
      {
        paper: "",
        coating: "",
        rawMaterials: [
          {
            item_id: undefined,
            material_name: "",
            material_type: "",
            size: "",
            material_description: "",
            quantity: 0,
            status: "",
            remarks: "",
          },
        ],
      },
    ],
  };

  const form = useForm<JobTicketFormValues>({
    resolver: zodResolver(jobTicketSchema) as any,
    defaultValues: baseDefaultValues,
  });
  const productTypeOptions = useOptionList("product_type", form.watch("productType"));
  const coatingOptions = useOptionList("coating_type", form.watch("paperTypes")?.map((p) => p.coating));
  const plateStatusOptions = useOptionList("plate_status", [form.watch("oldPlatesStatus"), form.watch("newPlatesStatus")]);
  const inkStatusOptions = useOptionList("ink_status", [
    ...(form.watch("inks") ?? []).map((ink) => ink.status),
    ...(form.watch("paperTypes") ?? []).flatMap((p) => (p.rawMaterials ?? []).map((rm) => rm.status)),
  ]);

  const {
    fields: paperTypeFields,
    append: appendPaperType,
    remove: removePaperType,
  } = useFieldArray({
    control: form.control,
    name: "paperTypes",
  });

  const {
    fields: inkFields,
    append: appendInk,
    remove: removeInk,
  } = useFieldArray({
    control: form.control,
    name: "inks",
  });

  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (file: File | null) => {
    if (file) {
      const validTypes = [
        "image/jpeg",
        "image/png",
        "image/svg+xml",
        "application/zip",
      ];
      const maxSize = 10 * 1024 * 1024; // 10MB

      if (validTypes.includes(file.type) && file.size <= maxSize) {
        setUploadedFile(file);
      } else {
        alert(
          "Invalid file type or size. Please upload a .jpg, .png, .svg, or .zip file under 10MB."
        );
      }
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    handleFileSelect(file);
  };

  const removeFile = () => {
    setUploadedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + sizes[i];
  };

  const onInvalid = (errors: FieldErrors<JobTicketFormValues>) => {
    toast.error("Cannot save job ticket", {
      description: getFirstValidationMessage(errors),
    });
  };

  async function onSubmit(data: JobTicketFormValues) {
    try {
      setIsSubmitting(true);
      const formattedData: Partial<CREATE_TICKETS> = {
        po_id: Number(data.customer_po),
        job_item: data.item,
        job_number: data.jobNumber,
        customer_id: Number(data.customer),
        job_name: data.jobName,
        product_type: data.productType,
        quantity: data.quantity ? Number(data.quantity) : undefined,
        delivery_date: data.deliveryDate
          ? toMySQLDateTime(data.deliveryDate)
          : undefined,
        wastage: data.wastage,
        order_received_date: data.orderReceivedDate
          ? toMySQLDateTime(data.orderReceivedDate)
          : undefined,
        job_open_date: data.jobOpenDate
          ? toMySQLDateTime(data.jobOpenDate)
          : undefined,
        packing_date: data.packingDate,
        expiry_date: data.expiryDate,
        tc_no: data.tcNo,
        batch_ref: data.batchRef,
        remarks: data.remarks,
        description: data.remarks,

        old_plate_quantity: data.oldPlatesQuantity
          ? Number(data.oldPlatesQuantity)
          : undefined,
        old_plate_status: data.oldPlatesStatus,
        old_plate_remarks: data.oldPlatesRemarks,
        new_plate_quantity: data.newPlatesQuantity
          ? Number(data.newPlatesQuantity)
          : undefined,
        new_plate_status: data.newPlatesStatus,
        new_plate_remarks: data.newPlatesRemarks,

        paperCoating: data.paperTypes.map((pt) => ({
          paper: pt.paper,
          coating: pt.coating,
          materials: pt.rawMaterials?.map((rm) => ({
            item_id: rm.item_id,
            material_type: rm.material_type,
            material_name: rm.material_name,
            size: rm.size,
            material_description: rm.material_description,
            quantity: rm.quantity,
            status: rm.status,
            remarks: rm.remarks,
          })),
        })),
        inks: data.inks
          ?.filter((ink) => ink.ink && ink.ink.trim() !== "")
          ?.map((ink) => ({
            ink: ink.ink,
            quantity: ink.quantity && ink.quantity.trim() !== "" ? ink.quantity : null,
            status: ink.status || null,
            remarks: ink.remarks || null,
          })),
        updated_by: user?.name || "User",
        updated_on: toMySQLDateTime(new Date()),
        status: ticketStatus,
      };

      const response = await jobTicketsApi.update(
        id,
        formattedData as CREATE_TICKETS
      );

      if (response.status === 200) {
        toast.success("Job Ticket updated successfully");

        // Build print data and show print dialog
                const allRawMaterials =
          data.paperTypes?.flatMap((p) => p.rawMaterials || []) || [];
        const matchingPo = purchaseOrderData.find(
          (po) => String(po.po_id) === data.customer_po
        );
        const pd: JobTicketPrintData = {
          jobNumber: data.jobNumber,
          productType: data.productType,
          orderReceivedDate: data.orderReceivedDate,
          quantity: data.quantity,
          jobOpenDate: data.jobOpenDate || new Date(),
          paperType: joinDistinct((data.paperTypes || []).map((p) => p.paper)),
          customer:
            customerData.find((c) => String(c.customer_id) === data.customer)
              ?.company_name || data.customer,
          coating: joinDistinct((data.paperTypes || []).map((p) => p.coating)),
          jobName: data.jobName,
          customerDeliveryDate: data.deliveryDate,
          packingDate: data.packingDate,
          expiryDate: data.expiryDate,
          poNo: matchingPo?.customer_po || String(data.customer_po),
          tcNo: data.tcNo || matchingPo?.TC_E_PR_No,
          batchRef: data.batchRef || matchingPo?.batch_ref,
          remarks: data.remarks,
          oldPlatesQuantity: data.oldPlatesQuantity,
          newPlatesQuantity: data.newPlatesQuantity,
          oldPlatesStatus: data.oldPlatesStatus || undefined,
          oldPlatesRemarks: data.oldPlatesRemarks || undefined,
          newPlatesStatus: data.newPlatesStatus || undefined,
          newPlatesRemarks: data.newPlatesRemarks || undefined,
          inks: (data.inks || [])
            .filter((i) => i.ink && i.ink.trim() !== "")
            .map((i) => ({
              ink: i.ink || "",
              quantity: i.quantity && i.quantity.trim() !== "" ? i.quantity : undefined,
              status: i.status || undefined,
              remarks: i.remarks || undefined,
            })),
          rawMaterials: allRawMaterials,
        };
        setPrintData(pd);
        setShowPrintDialog(true);
      }
    } catch (error) {
      console.error("Failed to update Job Ticket:", error);
      toast.error(getErrorMessage(error, "Failed to update Job Ticket"));
    } finally {
      setIsSubmitting(false);
    }
  }

  useEffect(() => {
    const fetchDataAndTicket = async () => {
      try {
        setIsPageLoading(true);
        isInitialLoad.current = true;

        // 1. Fetch reference data first
        const [poResponse, customerResponse, inventoryResponse] =
          await Promise.all([
            purchaseOrderApi.getAll(),
            CustomerApi.getAll(),
            inventoryApi.getAll(),
          ]);

        const pos = poResponse.data;
        const customers = customerResponse.data;
        const inventory = inventoryResponse.data;

        // Initial filter for Approved POs
        const filteredPOs = pos.filter(
          (p: PURCHASE_ORDER) => p.status === PurchaseOrderStatus.APPROVED
        );

        setPurchaseOrderData(filteredPOs);
        setCustomerData(customers);
        setInventoryList(inventory);
        dispatch(setReduxInventoryList(inventory));

        // Filter ink & others items from inventory
        const filteredInks = inventory.filter(
          (item: GET_ALL_INVENTORY) =>
            item.item_category === "INK" ||
            ["INK", "OTHER", "LAMINATING FILM", "SPIRAL"].includes(item.item_sub_category)
        );

        const uniqueInks = Array.from(
          new Set(
            filteredInks.map((item: GET_ALL_INVENTORY) =>
              item.size && item.size.trim() !== "" && item.size !== "N/A"
                ? `${item.item_name} - ${item.size}`
                : item.item_name
            )
          )
        ) as string[];

        const inkItems = uniqueInks.map((name: string) => ({
          value: name,
          label: name,
        }));
        setInkItems(inkItems);

        // 2. Now fetch the ticket detail
        const ticketResponse = await jobTicketsApi.getById(id);
        if (ticketResponse.status === 200) {
          const jt = ticketResponse.data;
          setTicketStatus(jt.status);

          // 3. Ensure the currently linked PO is in the list even if not APPROVED
          const currentPo = pos.find(
            (p: PURCHASE_ORDER) => String(p.po_id) === String(jt.po_id)
          );
          if (
            currentPo &&
            !filteredPOs.some((p) => String(p.po_id) === String(jt.po_id))
          ) {
            setPurchaseOrderData((prev) => [...prev, currentPo]);
          }

          // Find the matching PO for fallbacks
          const matchingPo = currentPo;

          form.reset({
            item: String(jt.job_item),
            customer_po: String(jt.po_id),
            po_id: Number(jt.po_id),
            orderReceivedDate: jt.order_received_date
              ? parseLocalDate(jt.order_received_date)
              : jt.created_on
              ? parseLocalDate(jt.created_on)
              : undefined,
            jobNumber: jt.job_number || String(jt.job_id),
            jobOpenDate: jt.job_open_date
              ? parseLocalDate(jt.job_open_date)
              : jt.created_on
              ? parseLocalDate(jt.created_on)
              : undefined,
            customer: String(jt.customer_id),
            jobName: jt.job_name,
            productType: jt.product_type || "",
            quantity: jt.quantity != null ? String(jt.quantity) : "",
            deliveryDate: jt.delivery_date
              ? parseLocalDate(jt.delivery_date)
              : undefined,
            wastage: jt.wastage || "",
            packingDate: jt.packing_date ? String(jt.packing_date) : "",
            expiryDate: jt.expiry_date ? String(jt.expiry_date) : "",
            // Prioritize JT data, fallback to PO data if missing
            tcNo: jt.tc_no || matchingPo?.TC_E_PR_No || "",
            batchRef: jt.batch_ref || matchingPo?.batch_ref || "",
            remarks: jt.remarks,
            oldPlatesQuantity: jt.old_plate_quantity
              ? String(jt.old_plate_quantity)
              : "",
            oldPlatesStatus: jt.old_plate_status || "",
            oldPlatesRemarks: jt.old_plate_remarks || "",
            newPlatesQuantity: jt.new_plate_quantity
              ? String(jt.new_plate_quantity)
              : "",
            newPlatesStatus: jt.new_plate_status || "",
            newPlatesRemarks: jt.new_plate_remarks || "",
            inks: jt.inks?.length
              ? jt.inks
                  .filter((v, i, a) => a.findIndex(t => (t.ink === v.ink && t.quantity === v.quantity && t.status === v.status && t.remarks === v.remarks)) === i)
                  .map((ink) => ({
                    ink: ink.ink,
                    quantity: String(ink.quantity || ""),
                    status: ink.status || "",
                    remarks: ink.remarks || "",
                  }))
              : [{ ink: "", quantity: "", status: "", remarks: "" }],
            paperTypes: mapPaperTypesFromTicket(jt),
          });

          // Mark initial load as complete after setting form data
          isInitialLoad.current = false;
        }
      } catch (error) {
        console.error("Failed to fetch initial data or job ticket:", error);
        toast.error(getErrorMessage(error, "Failed to load job ticket data"));
      } finally {
        setIsPageLoading(false);
        setRecordLoaded(true);
      }
    };

    fetchDataAndTicket();
  }, [id, dispatch]);

  useEffect(() => {
    const userData = getUser();
    if (userData) {
      setUser({
        name: userData.name || "User",
        email: userData.email ?? "",
        avatar: "",
      });
    }
  }, []);

  const selectedPoId = form.watch("customer_po");
  const selectedPoItems = selectedPoDetails?.po_items ?? [];

  useEffect(() => {
    const fetchPoDetails = async () => {
      if (!selectedPoId) {
        setSelectedPoDetails(null);
        return;
      } else {
        try {
          setFetchingDetails(true);
          const response = await purchaseOrderApi.getById(selectedPoId);
          if (response.status === 200) {
            const po = response.data;

            setSelectedPoDetails(po);

            if (po.customer) {
              // Only auto-fill customer if not already set or it's a manual change
              if (!isInitialLoad.current || !form.getValues("customer")) {
                form.setValue("customer", String(po.customer.customer_id));
              }
            }
            if (
              po.po_date &&
              (!isInitialLoad.current || !form.getValues("orderReceivedDate"))
            ) {
              form.setValue("orderReceivedDate", parseLocalDate(po.po_date));
            }

            form.setValue("tcNo", po.TC_E_PR_No);
            form.setValue("batchRef", po.batch_ref);
            isInitialLoad.current = false;

            isInitialLoad.current = false;
          }
        } catch (err) {
          console.error("Error fetching PO details", err);
        } finally {
          setFetchingDetails(false);
        }
      }
    };

    fetchPoDetails();
  }, [selectedPoId, form]);

  if (!canModifyJobTicket) {
    return <RestrictedRouteGuard />;
  }

  const renderFormField = <TName extends FieldPath<JobTicketFormValues>>(
    name: TName,
    render: Parameters<
      typeof FormField<JobTicketFormValues, TName>
    >["0"]["render"]
  ) => <FormField control={form.control} name={name} render={render} />;

  return (
    <div className="flex flex-1 flex-col gap-4 p-[24px] pt-0 mt-3">
      {isPageLoading && recordLoaded && <FullPageLoader />}
      <PageTitleWithBreadcrumb
        title="Edit Job Ticket"
        breadcrumbs={[
          { title: "Dashboard", href: "/dashboard" },
          { title: "Job Ticket", href: "/job-ticket" },
        ]}
      />
      {!recordLoaded && <FormSkeleton />}

      <Form {...form}>
        <div className={recordLoaded ? "contents" : "hidden"}>
        <form
          onSubmit={form.handleSubmit(onSubmit, onInvalid)}
          className="space-y-6 pb-0"
        >
          <div className="flex items-center justify-end gap-[16px] sm:justify-end w-full mt-6">
            <Button
              size="lg"
              variant="outline"
              type="button"
              onClick={() => router.push("/job-ticket")}
              disabled={isPageLoading || isSubmitting}
            >
              Cancel
            </Button>
            <Button
              size="lg"
              type="submit"
              className="bg-primary text-white"
              disabled={isPageLoading || isSubmitting}
            >
              {isSubmitting ? "Saving..." : "Save"}
            </Button>
          </div>
          <Card
            className={cn(
              "w-full rounded-xl border-[#E4E8F0] shadow-none flex flex-col"
            )}
          >
            <CardHeader className="flex flex-col gap-[0.5px]">
              <h3 className="mb-1 text-[15px] font-semibold text-[#14213D]">Job Ticket Details</h3>
              <p className="text-xs text-muted-foreground mb-4">
                Enter Job Ticket Details
              </p>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {renderFormField("customer_po", ({ field }) => (
                  <FormItem>
                    <FormLabel>PO Number</FormLabel>
                    <Combobox
                      items={purchaseOrderData.map((po) => ({
                        value: String(po.po_id),
                        label: String(po.customer_po),
                      }))}
                      value={field.value || ""}
                      onValueChange={(value) => {
                        field.onChange(value);
                        form.setValue("item", "");
                      }}
                      placeholder="Select PO Number"
                      searchPlaceholder="Search PO..."
                    />
                    <FormMessage />
                  </FormItem>
                ))}
                {renderFormField("item", ({ field }) => (
                  <FormItem>
                    <FormLabel>Item</FormLabel>
                    <Combobox
                      items={(() => {
                        const baseItems = selectedPoItems.map(
                          (item: PO_ITEMS) => ({
                            value: String(item.item_code),
                            label: String(item.item_code),
                          })
                        );
                        const currentValue = String(field.value || "");
                        if (
                          currentValue &&
                          !baseItems.some((i) => i.value === currentValue)
                        ) {
                          return [
                            { value: currentValue, label: currentValue },
                            ...baseItems,
                          ];
                        }
                        return baseItems;
                      })()}
                      value={field.value || ""}
                      onValueChange={(value) => {
                        field.onChange(value);
                        const selectedItem = selectedPoItems.find(
                          (i: PO_ITEMS) => i.item_code === value
                        );
                        if (selectedItem) {
                          form.setValue(
                            "quantity",
                            String(selectedItem.quantity)
                          );
                          form.setValue("jobName", selectedItem.description);
                        }
                      }}
                      placeholder={
                        fetchingDetails
                          ? "Loading items..."
                          : selectedPoItems.length > 0
                          ? "Select Item"
                          : "No items found"
                      }
                      disabled={!selectedPoId || fetchingDetails}
                      searchPlaceholder="Search item..."
                      emptyMessage={
                        fetchingDetails
                          ? "Loading..."
                          : "No items found in this PO"
                      }
                    />
                    <FormMessage />
                  </FormItem>
                ))}
                {renderFormField("jobNumber", ({ field }) => (
                  <FormItem>
                    <FormLabel>Job Number</FormLabel>
                    <FormControl>
                      <Input readOnly placeholder="MPL/8450/25/TIEP" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                ))}
                {renderFormField("orderReceivedDate", ({ field }) => (
                  <FormItem>
                    <FormLabel>Order Received Date</FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant={"outline"}
                            className={cn(
                              "w-full pl-3 text-left font-normal",
                              !field.value && "text-muted-foreground"
                            )}
                          >
                            {field.value
                              ? format(field.value, "PPP")
                              : format(new Date(), "PPP")}
                            <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={field.value}
                          onSelect={field.onChange}
                          disabled={(date) =>
                            date > new Date() || date < new Date("1900-01-01")
                          }
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {renderFormField("jobOpenDate", ({ field }) => (
                  <FormItem>
                    <FormLabel>Job Open Date</FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant={"outline"}
                            className={cn(
                              "w-full pl-3 text-left font-normal",
                              !field.value && "text-muted-foreground"
                            )}
                          >
                            {field.value
                              ? format(field.value, "PPP")
                              : format(new Date(), "PPP")}
                            <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={field.value}
                          onSelect={field.onChange}
                          disabled={(date) =>
                            date > new Date() || date < new Date("1900-01-01")
                          }
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                ))}
                {renderFormField("customer", ({ field }) => (
                  <FormItem>
                    <FormLabel>Customer</FormLabel>
                    <Combobox
                      items={customerData.map((customer) => ({
                        value: String(customer.customer_id),
                        label: `Job-${customer.customer_id} (${customer.company_name})`,
                      }))}
                      value={field.value || ""}
                      onValueChange={field.onChange}
                      placeholder="Select Customer"
                      searchPlaceholder="Search customer..."
                    />
                    <FormMessage />
                  </FormItem>
                ))}
                {renderFormField("jobName", ({ field }) => (
                  <FormItem>
                    <FormLabel>Job Name</FormLabel>
                    <FormControl>
                      <Input placeholder="Enter Job Name" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                ))}
              </div>
              {/* Product Details */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {renderFormField("productType", ({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Product Type <span className="text-red-500">*</span>
                    </FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Select Product Type" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {productTypeOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                ))}
                {renderFormField("quantity", ({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Quantity <span className="text-red-500">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input min={0} type="number" step="any"
                        placeholder="Enter Quantity"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                ))}
                {renderFormField("deliveryDate", ({ field }) => (
                  <FormItem>
                    <FormLabel>Delivery Date</FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant={"outline"}
                            className={cn(
                              "w-full pl-3 text-left font-normal",
                              !field.value && "text-muted-foreground"
                            )}
                          >
                            {field.value
                              ? format(field.value, "PPP")
                              : format(new Date(), "PPP")}
                            <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={field.value}
                          onSelect={field.onChange}
                          disabled={(date) => date < new Date("1900-01-01")}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                ))}
                {renderFormField("wastage", ({ field }) => (
                  <FormItem>
                    <FormLabel>Wastage %</FormLabel>
                    <FormControl>
                      <Input min={0} type="number" step="any"
                        placeholder="Enter Wastage"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                ))}
              </div>

              <div>
                <h3 className="text-sm font-medium mb-2">
                  Paper & Raw Material
                </h3>
                <p className="text-xs text-muted-foreground mb-4">
                  Select the Paper Type and corresponding Raw Material for this
                  job.
                </p>

                {paperTypeFields.map((field, index) => {
                  const rawMaterials =
                    form.watch(`paperTypes.${index}.rawMaterials`) || [];
                  return (
                    <div
                      key={field.id}
                      className="border rounded-lg p-4 mb-4 bg-muted/20"
                    >
                      <div className="flex justify-between items-center mb-4">
                        <h4 className="text-sm font-semibold">
                          Set {index + 1}
                        </h4>
                        <div className="flex space-x-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            onClick={() => {}}
                          >
                            <Edit2 className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            size="icon"
                            onClick={() => removePaperType(index)}
                            disabled={paperTypeFields.length <= 1}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                        {renderFormField(
                          `paperTypes.${index}.paper`,
                          ({ field }) => (
                            <FormItem>
                              <FormLabel>
                                Paper Type{" "}
                                <span className="text-red-500">*</span>
                              </FormLabel>
                              <PaperTypeCombobox
                                value={field.value}
                                onChange={(val) => {
                                  field.onChange(val);
                                  if (val) {
                                    const selectedPaper = inventoryList.find(
                                      (item) =>
                                        `${item.item_sub_category || ""} ${item.item_name}`.trim() ===
                                        val
                                    );
                                    if (selectedPaper) {
                                      const rawMaterialsData = form.getValues(
                                        `paperTypes.${index}.rawMaterials`
                                      );
                                      rawMaterialsData?.forEach(
                                        (_, rmIndex) => {
                                          form.setValue(
                                            `paperTypes.${index}.rawMaterials.${rmIndex}.size`,
                                            selectedPaper.size
                                          );
                                        }
                                      );
                                    }
                                  }
                                }}
                              />
                              <FormMessage />
                            </FormItem>
                          )
                        )}
                        {renderFormField(
                          `paperTypes.${index}.coating`,
                          ({ field }) => (
                            <FormItem>
                              <FormLabel>
                                Coating <span className="text-red-500">*</span>
                              </FormLabel>
                              <Select
                                onValueChange={field.onChange}
                                value={field.value}
                              >
                                <FormControl>
                                  <SelectTrigger className="w-full">
                                    <SelectValue placeholder="Select Coating" />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  {coatingOptions.map((option) => (
                                    <SelectItem key={option.value} value={option.value}>
                                      {option.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <FormMessage />
                            </FormItem>
                          )
                        )}
                      </div>

                      {/* Raw Materials for this Paper Type */}
                      <h5 className="text-xs font-medium mb-2 mt-2">
                        Raw Materials
                      </h5>
                      {rawMaterials.map((_rm, rmIndex: number) => (
                        <div
                          key={rmIndex}
                          className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-2"
                        >
                           {renderFormField(
                            `paperTypes.${index}.rawMaterials.${rmIndex}.size`,
                            ({ field }) => {
                              const selectedPaperName = form.watch(
                                `paperTypes.${index}.paper`
                              );
                              const filteredInventory = inventoryList.filter(
                                (item) =>
                                  `${item.item_sub_category || ""} ${item.item_name}`.trim() ===
                                  (selectedPaperName || "").trim()
                              );

                              return (
                                <FormItem>
                                  <FormLabel
                                    className={rmIndex !== 0 ? "sr-only" : ""}
                                  >
                                    Raw Material
                                  </FormLabel>
                                  <Select
                                    onValueChange={(val) => {
                                      field.onChange(val);
                                      const selectedMaterial =
                                        filteredInventory.find(
                                          (item) => (item.size || "") === val
                                        );
                                      if (selectedMaterial) {
                                        form.setValue(
                                          `paperTypes.${index}.rawMaterials.${rmIndex}.item_id`,
                                          selectedMaterial.item_id
                                        );
                                        form.setValue(
                                          `paperTypes.${index}.rawMaterials.${rmIndex}.material_type`,
                                          selectedMaterial.item_sub_category
                                        );
                                        form.setValue(
                                          `paperTypes.${index}.rawMaterials.${rmIndex}.material_name`,
                                          selectedMaterial.item_name
                                        );
                                      }
                                    }}
                                    value={field.value}
                                  >
                                    <FormControl>
                                      <SelectTrigger className="w-full">
                                        <SelectValue placeholder="Select Size" />
                                      </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                      {filteredInventory.map((item) => (
                                        <SelectItem
                                          key={item.item_id}
                                          value={item.size || ""}
                                        >
                                          {item.size || "No Size"}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  <FormMessage />
                                </FormItem>
                              );
                            }
                          )}
                          {renderFormField(
                            `paperTypes.${index}.rawMaterials.${rmIndex}.quantity`,
                            ({ field }) => (
                              <FormItem>
                                <FormLabel
                                  className={rmIndex !== 0 ? "sr-only" : ""}
                                >
                                  Quantity
                                </FormLabel>
                                <FormControl>
                                  <Input min={0} type="number" step="any"
                                    placeholder="Enter Quantity"
                                    {...field}
                                    onChange={(e) =>
                                      field.onChange(
                                        e.target.value === ""
                                          ? 0
                                          : Number(e.target.value)
                                      )
                                    }
                                  />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )
                          )}
                          {renderFormField(
                            `paperTypes.${index}.rawMaterials.${rmIndex}.status`,
                            ({ field }) => (
                              <FormItem>
                                <FormLabel
                                  className={rmIndex !== 0 ? "sr-only" : ""}
                                >
                                  Status
                                </FormLabel>
                                <Select
                                  onValueChange={field.onChange}
                                  value={field.value}
                                >
                                  <FormControl>
                                    <SelectTrigger className="w-full">
                                      <SelectValue placeholder="Select Status" />
                                    </SelectTrigger>
                                  </FormControl>
                                  <SelectContent>
                                    {inkStatusOptions.map((option) => (
                                      <SelectItem key={option.value} value={option.value}>
                                        {option.label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <FormMessage />
                              </FormItem>
                            )
                          )}
                          {renderFormField(
                            `paperTypes.${index}.rawMaterials.${rmIndex}.remarks`,
                            ({ field }) => (
                              <FormItem>
                                <FormLabel
                                  className={rmIndex !== 0 ? "sr-only" : ""}
                                >
                                  Remarks
                                </FormLabel>
                                <FormControl>
                                  <Input
                                    placeholder="Enter Remarks"
                                    {...field}
                                  />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )
                          )}
                          <div className="flex items-end pb-2">
                            <Button
                              type="button"
                              variant="destructive"
                              size="icon"
                              onClick={() => {
                                const current =
                                  form.getValues(
                                    `paperTypes.${index}.rawMaterials`
                                  ) || [];
                                if (current.length > 1) {
                                  form.setValue(
                                    `paperTypes.${index}.rawMaterials`,
                                    current.filter(
                                      (_, i: number) => i !== rmIndex
                                    )
                                  );
                                }
                              }}
                              disabled={rawMaterials.length <= 1}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      ))}
                      <div className="flex justify-end mt-1 mb-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const current =
                              form.getValues(
                                `paperTypes.${index}.rawMaterials`
                              ) || [];
                            form.setValue(`paperTypes.${index}.rawMaterials`, [
                              ...current,
                              {
                                item_id: undefined,
                                material_name: "",
                                material_type: "",
                                size: "",
                                material_description: "",
                                quantity: 0,
                                status: "",
                                remarks: "",
                              },
                            ]);
                          }}
                        >
                          <Plus className="h-4 w-4 mr-1" /> Add Material
                        </Button>
                      </div>
                    </div>
                  );
                })}
                <div className="flex justify-end mt-2">
                  <Button
                    type="button"
                    onClick={() => {
                      appendPaperType({
                        paper: "",
                        coating: "",
                        rawMaterials: [
                          {
                            item_id: undefined,
                            material_name: "",
                            material_type: "",
                            size: "",
                            material_description: "",
                            quantity: 0,
                            status: "",
                            remarks: "",
                          },
                        ],
                      });
                    }}
                    className="bg-primary text-white hover:bg-primary/90"
                  >
                    Add More Sets
                  </Button>
                </div>
              </div>

              {/* Dates */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {renderFormField("packingDate", ({ field }) => (
                  <FormItem>
                    <FormLabel>Packing Date</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Enter Packing Date e.g. Apr 2026"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                ))}
                {renderFormField("expiryDate", ({ field }) => (
                  <FormItem>
                    <FormLabel>Expiry Date</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Enter Expiry Date e.g. Apr 2031"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                ))}
              </div>

              <div className="grid grid-cols-2 md:grid-cols-2 gap-4">
                {renderFormField("tcNo", ({ field }) => (
                  <FormItem>
                    <FormLabel>TC No</FormLabel>
                    <FormControl>
                      <Input readOnly placeholder="Enter TC No" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                ))}
                {renderFormField("batchRef", ({ field }) => (
                  <FormItem>
                    <FormLabel>Batch Ref</FormLabel>
                    <FormControl>
                      <Input
                        readOnly
                        placeholder="Enter Batch Ref"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                ))}
              </div>

              {renderFormField("remarks", ({ field }) => (
                <FormItem>
                  <FormLabel>Remarks</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Enter Remarks"
                      className="resize-none"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              ))}

              {/* CTP Plates */}
              <div>
                <h3 className="text-sm font-medium mb-2">CTP Plates</h3>
                <p className="text-xs text-muted-foreground mb-4">
                  Select the CTP Plates for Old and New Plates.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3  gap-4 mb-2">
                  {renderFormField("oldPlatesQuantity", ({ field }) => (
                    <FormItem>
                      <FormLabel>Old Plates Quantity</FormLabel>
                      <FormControl>
                        <Input min={0} type="number" step="any"
                          placeholder="Quantity"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  ))}
                  {renderFormField("oldPlatesStatus", ({ field }) => (
                    <FormItem>
                      <FormLabel>Old Plates Status</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}
                      >
                        <FormControl>
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Status" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {plateStatusOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  ))}
                  {renderFormField("oldPlatesRemarks", ({ field }) => (
                    <FormItem>
                      <FormLabel>Old Plates Remarks</FormLabel>
                      <FormControl>
                        <Input placeholder="Remarks" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  ))}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {renderFormField("newPlatesQuantity", ({ field }) => (
                    <FormItem>
                      <FormLabel>New Plates Quantity</FormLabel>
                      <FormControl>
                        <Input min={0} type="number" step="any"
                          placeholder="Quantity"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  ))}
                  {renderFormField("newPlatesStatus", ({ field }) => (
                    <FormItem>
                      <FormLabel>New Plates Status</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}
                      >
                        <FormControl>
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Status" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {plateStatusOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  ))}
                  {renderFormField("newPlatesRemarks", ({ field }) => (
                    <FormItem>
                      <FormLabel>New Plates Remarks</FormLabel>
                      <FormControl>
                        <Input placeholder="Remarks" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  ))}
                </div>
              </div>

              {/* Ink Section with updated delete logic */}
              <div>
                <h3 className="text-sm font-medium">Ink & Others</h3>
                <p className="text-xs text-muted-foreground mb-4">
                  Select the Ink or other material that best fits your needs.
                </p>

                {inkFields.map((field, index) => (
                  <div key={field.id} className="flex gap-2 mb-2">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 flex-1">
                      {renderFormField(`inks.${index}.ink`, ({ field }) => (
                        <FormItem>
                          <FormLabel className={index !== 0 ? "sr-only" : ""}>
                            Ink & Others
                          </FormLabel>
                          <Combobox
                            items={inkItems}
                            value={field.value || ""}
                            onValueChange={field.onChange}
                            placeholder="Select or enter item"
                            searchPlaceholder="Search ink & others..."
                            allowCreate
                          />
                          <FormMessage />
                        </FormItem>
                      ))}
                      {renderFormField(
                        `inks.${index}.quantity`,
                        ({ field }) => (
                          <FormItem>
                            <FormLabel className={index !== 0 ? "sr-only" : ""}>
                              Quantity
                            </FormLabel>
                            <FormControl>
                              <Input min={0} type="number" step="any"
                                placeholder="Enter Quantity"
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )
                      )}
                      {renderFormField(`inks.${index}.status`, ({ field }) => (
                        <FormItem>
                          <FormLabel className={index !== 0 ? "sr-only" : ""}>
                            Status
                          </FormLabel>
                          <Select
                            onValueChange={field.onChange}
                            value={field.value}
                          >
                            <FormControl>
                              <SelectTrigger className="w-full">
                                <SelectValue placeholder="Select an Status" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {inkStatusOptions.map((option) => (
                                <SelectItem key={option.value} value={option.value}>
                                  {option.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      ))}
                      {renderFormField(`inks.${index}.remarks`, ({ field }) => (
                        <FormItem>
                          <FormLabel className={index !== 0 ? "sr-only" : ""}>
                            Remarks
                          </FormLabel>
                          <FormControl>
                            <Input placeholder="Enter Remarks" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      ))}
                    </div>
                    <div className="flex space-x-2 items-end pb-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => {}}
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        onClick={() => removeInk(index)}
                        disabled={inkFields.length <= 1} // Disable if only one item
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
                <div className="flex justify-end mt-2">
                  <Button
                    type="button"
                    onClick={() =>
                      appendInk({
                        ink: "",
                        quantity: "",
                        status: "",
                        remarks: "",
                      })
                    }
                    className="bg-primary text-white hover:bg-primary/90"
                  >
                    Add More
                  </Button>
                </div>
              </div>

              {/* Artwork */}
              <div>
                <h3 className="text-sm font-medium mb-2">Artwork</h3>
                <div
                  className="border-2 border-dashed rounded-lg p-10 flex flex-col items-center justify-center text-center cursor-pointer hover:border-gray-400 transition-colors"
                  onClick={() => fileInputRef.current?.click()}
                  onDrop={handleDrop}
                  onDragOver={(e) => e.preventDefault()}
                >
                  <CloudUpload className="h-10 w-10 text-muted-foreground mb-2" />
                  <p className="text-sm font-medium">
                    Drag your file(s) or{" "}
                    <span className="font-bold underline">browse</span>
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Max 10 MB files are allowed
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.svg,.zip"
                    className="hidden"
                    onChange={(e) =>
                      handleFileSelect(e.target.files?.[0] || null)
                    }
                  />
                </div>
                <p className="text-xs text-muted-foreground mt-2 mb-3">
                  Only support .jpg, .png and .svg and zip files
                </p>

                {/* File Preview */}
                {uploadedFile && (
                  <div className="mt-4 border rounded-lg p-3 flex items-center justify-between bg-gray-50">
                    <div className="flex items-center gap-3">
                      <div className="bg-blue-100 p-2 rounded">
                        <FileArchive className="h-6 w-6 text-blue-600" />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-sm font-medium">
                          {uploadedFile.name}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {formatFileSize(uploadedFile.size)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={removeFile}
                      className="p-1 hover:bg-gray-200 rounded-full transition-colors"
                    >
                      <X className="h-5 w-5 text-gray-600" />
                    </button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </form>
        </div>
      </Form>

      {/* Print dialog — shown after successful save */}
      {printData && (
        <JobTicketPrintDialog
          open={showPrintDialog}
          onOpenChange={(open) => {
            if (!open) {
              setShowPrintDialog(false);
              setPrintData(null);
              router.push("/job-ticket");
            }
          }}
          data={printData}
          onDecline={() => {
            setShowPrintDialog(false);
            setPrintData(null);
            router.push("/job-ticket");
          }}
        />
      )}
    </div>
  );
}

export default EditJobTicket;
