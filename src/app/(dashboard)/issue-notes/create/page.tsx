"use client";
import PageTitleWithBreadcrumb from "@/components/shared/page-title-with-breadcrumb";
import { getErrorMessage } from "@/lib/error-utils";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { createIssueNoteSchema } from "@/modules/issue-notes/validation";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { CalendarIcon, Loader2, PlusIcon, Trash2 } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";
import { useEffect, useState } from "react";
import { issueNotesApi } from "@/modules/issue-notes/api";
import { jobTicketsApi } from "@/modules/job-tickets/api";
import { inventoryApi } from "@/modules/inventory/api";
import { toast } from "sonner";
import { getUser } from "@/lib/auth";
import { Combobox } from "@/components/shared/combobox";
import { FullPageLoader } from "@/components/shared/loader";
import { JobTicketStatus } from "@/config/enum";
import { ALL_TICKETS } from "@/modules/job-tickets/types";
import { GET_ALL_INVENTORY } from "@/modules/inventory/types";
import { findInventoryItem } from "@/modules/inventory/utils";
import { MRN, mrnApi } from "@/modules/mrn/api";

type IssueNoteFormValues = z.infer<typeof createIssueNoteSchema>;

function CreateIssueNote() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [user, setUser] = useState<{ name: string } | null>(null);

  const [jobs, setJobs] = useState<{ value: string; label: string }[]>([]);
  const [rawInventory, setRawInventory] = useState<GET_ALL_INVENTORY[]>([]);

  const [jobMaterials, setJobMaterials] = useState<
    { value: number; label: string; quantity: number }[]
  >([]);

  const [isFetchingJob, setIsFetchingJob] = useState(false);
  // MRNs waiting to be issued; picking one fills the items list
  const [pendingMrns, setPendingMrns] = useState<MRN[]>([]);
  const [selectedMrn, setSelectedMrn] = useState<MRN | null>(null);

  useEffect(() => {
    const userData = getUser();
    if (userData) {
      setUser({ name: userData.name || "User" });
    }

    const fetchJobs = async () => {
      try {
        setIsLoading(true);
        const response = await jobTicketsApi.getAll();
        if (response.status === 200) {
          setJobs(
            response.data.filter((job: ALL_TICKETS) => job.status !== JobTicketStatus.CANCELLED).map((job: ALL_TICKETS) => ({
              value: job.job_id.toString(),
              label: job.job_number || `Job #${job.job_id}`,
            }))
          );
        }
      } catch (err) {
        console.error("Failed to fetch jobs", err);
      } finally {
        setIsLoading(false);
      }
    };

    const fetchInventory = async () => {
      try {
        const response = await inventoryApi.getAll();
        if (response.status === 200) {
          setRawInventory(response.data);
        }
      } catch (error) {
        console.error("Failed to fetch inventory items", error);
      }
    };

    fetchJobs();
    fetchInventory();
    mrnApi
      .getAll("PENDING")
      .then((res) => setPendingMrns(res.data))
      .catch((error) => console.error("Failed to fetch MRNs", error));
  }, []);

  const fetchJobById = async (jobId: number) => {
    try {
      setIsFetchingJob(true);

      const response = await jobTicketsApi.getById(jobId);

      if (response.status === 200 && response.data) {
        const jobData = response.data;

        const materialsMap = new Map<number, {
          value: number;
          label: string;
          quantity: number;
        }>();

        if (jobData.paperCoating && Array.isArray(jobData.paperCoating)) {
          jobData.paperCoating.forEach((pc: any) => {
            if (pc.materials && Array.isArray(pc.materials)) {
              pc.materials.forEach((material: any) => {
                if (material.item_id) {
                  const itemLabel =
                    `${material.material_type} ${material.material_name} ${material.size}`.trim();

                  if (materialsMap.has(material.item_id)) {
                    const existing = materialsMap.get(material.item_id)!;
                    materialsMap.set(material.item_id, {
                      ...existing,
                      quantity: existing.quantity + Number(material.quantity || 0),
                    });
                  } else {
                    materialsMap.set(material.item_id, {
                      value: material.item_id,
                      label: itemLabel,
                      quantity: Number(material.quantity || 0),
                    });
                  }
                }
              });
            }
          });
        }

        if (jobData.inks && Array.isArray(jobData.inks)) {
          jobData.inks.forEach((ink: any) => {
            if (ink.ink) {
              const itemLabel = ink.ink.trim();
              let itemId = ink.item_id;
              
              if (!itemId) {
                const matchedItem = findInventoryItem(rawInventory, { item_name: itemLabel });
                if (matchedItem) {
                  itemId = matchedItem.item_id;
                }
              }

              if (itemId) {
                if (materialsMap.has(itemId)) {
                  const existing = materialsMap.get(itemId)!;
                  materialsMap.set(itemId, {
                    ...existing,
                    quantity: existing.quantity + Number(ink.quantity || 0),
                  });
                } else {
                  materialsMap.set(itemId, {
                    value: itemId,
                    label: itemLabel,
                    quantity: Number(ink.quantity || 0),
                  });
                }
              } else {
                toast.warning(`Ink "${itemLabel}" is not in inventory, so it can't be issued`);
              }
            }
          });
        }

        setJobMaterials(Array.from(materialsMap.values()));
      }
    } catch (error) {
      console.error("Failed to fetch job details:", error);
      setJobMaterials([]);
    } finally {
      setIsFetchingJob(false);
    }
  };

  const handleJobChange = (jobId: string) => {
    const id = Number(jobId);

    if (id > 0) {
      fetchJobById(id);
    } else {
      setJobMaterials([]);
    }
  };

  const handleMrnChange = (mrnId: string) => {
    const mrn = pendingMrns.find((m) => m.id.toString() === mrnId) ?? null;
    setSelectedMrn(mrn);
    if (mrn) {
      replace(mrn.items.map((i) => ({ item_id: i.item_id, quantity: Number(i.quantity) })));
    }
  };

  // The MRN's items first, then the job's materials that aren't already listed
  const mrnMaterials = (selectedMrn?.items ?? []).map((i) => ({
    value: i.item_id,
    label: i.item_name || `Item ${i.item_id}`,
    quantity: Number(i.quantity),
  }));
  const linked = [...mrnMaterials, ...jobMaterials.filter((m) => !mrnMaterials.some((x) => x.value === m.value))];
  // With no job or MRN to narrow it down, any stock item can be issued
  const itemChoices = linked.length
    ? linked
    : rawInventory.map((inv) => ({
        value: inv.item_id,
        label: [inv.item_sub_category, inv.item_name, inv.size].filter(Boolean).join(" "),
        quantity: 0,
      }));

  const handleItemChange = (index: number, itemValue: number) => {
    const selectedMaterial = itemChoices.find((m) => m.value === itemValue);

    if (selectedMaterial?.quantity) {
      form.setValue(`items.${index}.quantity`, selectedMaterial.quantity);
    }
  };

  const defaultValues: IssueNoteFormValues = {
    date: new Date(),
    collector_name: "",
    remarks: "",
    job_id: 0,
    mrn_id: 0,
    items: [{ item_id: 0, quantity: 0 }],
  };

  const form = useForm<IssueNoteFormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(createIssueNoteSchema) as any,
    defaultValues: defaultValues as any,
  });

  const { fields, append, remove, replace } = useFieldArray({
    control: form.control,
    name: "items",
  });

  async function onSubmit(values: IssueNoteFormValues) {
    try {
      setIsSubmitting(true);

      const payload = {
        ...values,
        date: format(values.date, "yyyy-MM-dd HH:mm:ss"),
        job_id: values.job_id || undefined, // left out (saved as NULL) when there is no related job
        mrn_id: values.mrn_id || undefined,
        created_by: user?.name || "User",
        items: values.items,
      };

      const response = await issueNotesApi.create(payload);

      if (response.status === 201 || response.status === 200) {
        // Update Job Ticket status to IN_PRODUCTION
        if (values.job_id) {
          try {
            await jobTicketsApi.patch(values.job_id, {
              status: JobTicketStatus.IN_PRODUCTION,
              updated_by: user?.name || "User",
            });
          } catch (err) {
            console.error("Failed to update Job Ticket status:", err);
          }
        }
        toast.success("Issue Note Created successfully");
        router.push("/issue-notes");
      }
    } catch (error) {
      console.error("Failed to create Issue Note:", error);
      const errorMessage = getErrorMessage(error, "Failed to create Issue Note");
      if (errorMessage.includes("has only") && errorMessage.includes("in stock")) {
        toast.warning(errorMessage);
      } else {
        toast.error(errorMessage);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-1 flex-col gap-4 p-[24px] pt-0 mt-3">
        <PageTitleWithBreadcrumb
          title="Create Issue Material"
          breadcrumbs={[
            { title: "Dashboard", href: "/dashboard" },
            { title: "Create", href: "#" },
          ]}
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Skeleton className="h-[350px] w-full rounded-xl" />
          <Skeleton className="h-[350px] w-full rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-4 p-[24px] pt-0 mt-3 relative">
      {isSubmitting && <FullPageLoader />}
      <PageTitleWithBreadcrumb
        title="Material Issue Note"
        breadcrumbs={[
          { title: "Dashboard", href: "/dashboard" },
          { title: "Issue Material", href: "/issue-notes" },
        ]}
      />

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <h3 className="text-[15px] font-semibold text-[#14213D]">Issue Note Details</h3>
                <p className="text-sm text-muted-foreground">
                  General information about this issue note
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <FormField
                  control={form.control}
                  name="date"
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <FormLabel>
                        Date <span className="text-red-500">*</span>
                      </FormLabel>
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
                              {field.value ? (
                                format(field.value, "PPP")
                              ) : (
                                <span>Pick a date</span>
                              )}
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
                  )}
                />

                <FormField
                  control={form.control}
                  name="collector_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Collector Name <span className="text-red-500">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input placeholder="Enter Collector Name" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="mrn_id"
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <FormLabel>Material Requisition (MRN)</FormLabel>
                      <Combobox
                        items={pendingMrns.map((m) => ({
                          value: m.id.toString(),
                          label: `${m.mrn_no} (${m.items.length} item${m.items.length === 1 ? "" : "s"})`,
                        }))}
                        value={field.value ? field.value.toString() : ""}
                        onValueChange={(val) => {
                          field.onChange(val ? Number(val) : 0);
                          handleMrnChange(val);
                        }}
                        placeholder={pendingMrns.length ? "Select MRN" : "No MRNs waiting"}
                        searchPlaceholder="Search MRN..."
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="job_id"
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <FormLabel>
                        Related Job
                      </FormLabel>
                      <Combobox
                        items={jobs}
                        value={field.value ? field.value.toString() : ""}
                        onValueChange={(val) => {
                          field.onChange(val ? Number(val) : 0);
                          handleJobChange(val);
                        }}
                        placeholder="Select Job"
                        searchPlaceholder="Search job..."
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="remarks"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Remarks</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="Purpose of this issue"
                          className="resize-none"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#14213D]">Items List</h3>
                  <p className="text-sm text-muted-foreground">
                    Specify items to be issued
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => append({ item_id: 0, quantity: 0 })}
                >
                  <PlusIcon className="mr-2 h-4 w-4" /> Add Item
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                {fields.map((item, index) => (
                  <div
                    key={item.id}
                    className="flex gap-4 items-start p-4 border rounded-lg bg-muted/20 relative"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1">
                      <FormField
                        control={form.control}
                        name={`items.${index}.item_id`}
                        render={({ field }) => (
                          <FormItem className="flex flex-col">
                            <FormLabel>Item Name</FormLabel>
                            <Combobox
                              items={itemChoices.map((m) => ({
                                value: m.value.toString(),
                                label: m.label,
                              }))}
                              value={field.value ? field.value.toString() : ""}
                              onValueChange={(val) => {
                                field.onChange(val ? Number(val) : 0);
                                handleItemChange(index, val ? Number(val) : 0);
                              }}
                              placeholder={
                                isFetchingJob ? "Loading..." : "Select Item"
                              }
                              searchPlaceholder="Search item..."
                              disabled={isFetchingJob}
                            />
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name={`items.${index}.quantity`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Quantity</FormLabel>
                            <FormControl>
                              <Input min={0} type="number" step="any"
                                placeholder="0"
                                {...field}
                                onChange={(e) =>
                                  field.onChange(Number(e.target.value))
                                }
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    {fields.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-destructive mt-8"
                        onClick={() => remove(index)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
          <div className="flex items-center justify-end gap-[16px] mt-6">
            <Button
              size="lg"
              variant="outline"
              type="button"
              onClick={() => router.push("/issue-notes")}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              size="lg"
              type="submit"
              className="bg-primary text-white"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating...
                </>
              ) : (
                "Create Material Issue Note"
              )}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}

export default CreateIssueNote;
