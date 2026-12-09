"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { format } from "date-fns";
import { CalendarIcon, Loader2, PlusIcon, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Combobox } from "@/components/shared/combobox";
import { FullPageLoader } from "@/components/shared/loader";
import { cn } from "@/lib/utils";
import { inventoryApi } from "@/modules/inventory/api";
import { GET_ALL_INVENTORY } from "@/modules/inventory/types";
import { MRNPayload } from "@/modules/mrn/api";

const mrnSchema = z.object({
  mrn_date: z.date({ message: "Date is required" }),
  remarks: z.string().optional(),
  items: z
    .array(
      z.object({
        item_id: z.string().min(1, "Item is required"),
        quantity: z.coerce.number().gt(0, "Enter a quantity above 0"),
      })
    )
    .min(1, "Add at least one item"),
});

export type MRNFormValues = z.infer<typeof mrnSchema>;

const EMPTY_ITEM = { item_id: "", quantity: 0 };

/** Create and edit form for a Material Requisition Note; the number is shown, never typed */
export function MRNForm({
  mrnNo,
  initial,
  submitLabel,
  onSubmit,
}: {
  mrnNo: string;
  initial?: MRNFormValues;
  submitLabel: string;
  onSubmit: (payload: MRNPayload) => Promise<void>;
}) {
  const router = useRouter();
  const [inventory, setInventory] = useState<GET_ALL_INVENTORY[]>([]);

  useEffect(() => {
    inventoryApi
      .getAll()
      .then((res) => setInventory(res.data))
      .catch((error) => console.error("Failed to fetch inventory items", error));
  }, []);

  const itemOptions = useMemo(
    () =>
      inventory.map((item) => ({
        value: item.item_id.toString(),
        label: item.size
          ? `${item.item_sub_category} ${item.item_name} (${item.size})`
          : `${item.item_sub_category ?? ""} ${item.item_name}`.trim(),
      })),
    [inventory]
  );

  const form = useForm<MRNFormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(mrnSchema) as any,
    defaultValues: initial ?? { mrn_date: new Date(), remarks: "", items: [EMPTY_ITEM] },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });
  const { isSubmitting } = form.formState;

  const submitting = useRef(false);
  async function submit(values: MRNFormValues) {
    if (submitting.current) return; // blocks a double click
    submitting.current = true;
    try {
      await onSubmit({
        mrn_date: format(values.mrn_date, "yyyy-MM-dd"),
        remarks: values.remarks,
        items: values.items.map((i) => ({ item_id: Number(i.item_id), quantity: i.quantity })),
      });
    } finally {
      submitting.current = false;
    }
  }

  return (
    <Form {...form}>
      {isSubmitting && <FullPageLoader />}
      <form onSubmit={form.handleSubmit(submit)} className="space-y-6">
        <Card>
          <CardHeader>
            <h3 className="text-[15px] font-semibold text-[#14213D]">Basic Information</h3>
            <p className="text-sm text-muted-foreground">General details of the material requisition</p>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormItem>
              <FormLabel>MRN No</FormLabel>
              <Input value={mrnNo} readOnly disabled className="bg-muted/50" />
            </FormItem>

            <FormField
              control={form.control}
              name="mrn_date"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>
                    Date <span className="text-red-500">*</span>
                  </FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          className={cn("w-full pl-3 text-left font-normal", !field.value && "text-muted-foreground")}
                        >
                          {field.value ? format(field.value, "PPP") : <span>Pick a date</span>}
                          <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus />
                    </PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="remarks"
              render={({ field }) => (
                <FormItem className="md:col-span-2">
                  <FormLabel>Remarks</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Enter any notes" className="resize-none" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <h3 className="text-[15px] font-semibold text-[#14213D]">Items List</h3>
              <p className="text-sm text-muted-foreground">Stock items requested in this MRN</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => append(EMPTY_ITEM)}>
              <PlusIcon className="mr-2 h-4 w-4" /> Add Item
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {fields.map((row, index) => {
              const stock = inventory.find((inv) => inv.item_id.toString() === form.watch(`items.${index}.item_id`));
              return (
                <div key={row.id} className="relative flex items-start gap-4 rounded-lg border bg-muted/20 p-4">
                  <div className="grid flex-1 grid-cols-1 gap-4 md:grid-cols-4">
                    <FormField
                      control={form.control}
                      name={`items.${index}.item_id`}
                      render={({ field }) => (
                        <FormItem className="flex flex-col md:col-span-2">
                          <FormLabel>Item Name</FormLabel>
                          <Combobox
                            items={itemOptions}
                            value={field.value}
                            onValueChange={field.onChange}
                            placeholder="Select Item"
                            searchPlaceholder="Search item..."
                          />
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormItem>
                      <FormLabel>Unit</FormLabel>
                      <Input
                        value={stock ? `${stock.unit_of_measure || "-"} (${Number(stock.quantity) || 0} in stock)` : "-"}
                        disabled
                        className="bg-muted/50"
                      />
                    </FormItem>
                    <FormField
                      control={form.control}
                      name={`items.${index}.quantity`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Quantity</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              min={0}
                              step="any"
                              placeholder="0"
                              {...field}
                              onChange={(e) => field.onChange(Number(e.target.value))}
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
                      className="mt-8 text-destructive"
                      onClick={() => remove(index)}
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>

        <div className="mt-6 flex items-center justify-end gap-[16px]">
          <Button
            size="lg"
            variant="outline"
            type="button"
            onClick={() => router.push("/material-requisition")}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button size="lg" type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving...
              </>
            ) : (
              submitLabel
            )}
          </Button>
        </div>
      </form>
    </Form>
  );
}
