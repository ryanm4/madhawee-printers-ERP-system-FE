"use client";
import { parseLocalDate } from "@/hooks/sql-date-time";
import PageTitleWithBreadcrumb from "@/components/shared/page-title-with-breadcrumb";
import { FormSkeleton } from "@/components/shared/page-skeletons";
import { GET_ALL_USER } from "@/modules/users/types";
import { userApi } from "@/modules/users/api";
import { getErrorMessage } from "@/lib/error-utils";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { purchaseOrderScheme } from "@/modules/purchase-order/validation";
import { cn } from "@/lib/utils";
import { useRouter, useParams } from "next/navigation";
import { FieldPath, useFieldArray, useForm } from "react-hook-form";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { CalendarIcon, Edit2, Loader2, PlusIcon, Trash2 } from "lucide-react";
import { FullPageLoader } from "@/components/shared/loader";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";
import { PRODUCT_TYPES, PurchaseOrderType } from "@/config/enum";
import { useEffect, useRef, useState } from "react";
import { CustomerApi } from "@/modules/customer/api";
import { CUSTOMER } from "@/modules/customer/types";
import { QUOTATIONS } from "@/modules/quotations/types";
import { quotationApi } from "@/modules/quotations/api";
import { purchaseOrderApi } from "@/modules/purchase-order/api";
import { purchaseOrderFromQuotation } from "@/modules/purchase-order/from-quotation";
import { toast } from "sonner";
import {
  CREATE_PURCHASE_ORDER,
} from "@/modules/purchase-order/types";
import { Combobox } from "@/components/shared/combobox";
import { getUser } from "@/lib/auth";
import { RestrictedRouteGuard } from "@/components/shared/restricted-route-guard";
import { usePermissions } from "@/hooks/use-permissions";

type PurchaseOrderFormValues = z.infer<typeof purchaseOrderScheme>;

function EditPurchaseOrder() {
  const { canModifyPO } = usePermissions();
  const router = useRouter();
  const params = useParams();
  const [customer, setCustomer] = useState<CUSTOMER[]>([]);
  const [quotationList, setQuotationList] = useState<QUOTATIONS[]>([]);
  const [userList, setUserList] = useState<GET_ALL_USER[]>([]);
  const [loading, setLoading] = useState(false);
  // False until the record has been fetched; until then a skeleton stands in for the form
  const [recordLoaded, setRecordLoaded] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [user, setUser] = useState<{
    name: string;
    email: string;
    avatar: string;
  } | null>(null);
  const id = params.id as string;
  useEffect(() => {
    getCustomerList();
    getQuotationList();
    getUserList();
    const userData = getUser();
    if (userData) {
      setUser({
        name: userData.name || "User",
        email: userData.email ?? "",
        avatar: "",
      });
    }
  }, [id]);

  const getCustomerList = async () => {
    try {
      setLoading(true);
      const response = await CustomerApi.getAll();
      setCustomer(response.data);
    } catch {
      console.error("Failed to fetch customers");
    } finally {
      setLoading(false);
    }
  };


  const getUserList = async () => {
    try {
      const response = await userApi.getAll();
      if (response.status === 200) {
        setUserList(response?.data?.users);
      }
    } catch {
      console.error("Failed to fetch users");
    }
  };

  const getQuotationList = async () => {
    try {
      setLoading(true);
      const response = await quotationApi.getAll();
      setQuotationList(response.data);
    } catch {
      console.error("Failed to fetch quotations");
    } finally {
      setLoading(false);
    }
  };

  const baseDefaultValues: PurchaseOrderFormValues = {
    customer: "",
    customerAddress: "",
    customerEmail: "",
    customerPhone: "",
    customer_po: "",
    quotationId: "",
    tceprNo: "",
    purchaseOrderType: PurchaseOrderType.TIEP,
    batchRef: "",
    salesRef: "",
    poDate: new Date(),
    currency: "LKR",
    itemDetails: [
      { itemCode: "", description: "", quantity: "", unit: 0, price: "" },
    ],
  };

  const form = useForm<PurchaseOrderFormValues>({
    resolver: zodResolver(purchaseOrderScheme) as any,
    defaultValues: baseDefaultValues,
  });

  const {
    fields: itemDetailsFields,
    append: appendItemDetails,
    remove: removeItemDetails,
    replace: replaceItemDetails,
  } = useFieldArray({
    control: form.control,
    name: "itemDetails",
  });

  // Tracks the latest selected quotation so a slow earlier response can't overwrite a newer pick
  const selectedQuotationRef = useRef<string>("");

  const populateFromQuotation = async (quoteId: string) => {
    selectedQuotationRef.current = quoteId;
    if (!quoteId) return;

    try {
      setLoading(true);
      const { data: quote } = await quotationApi.getById(quoteId);
      if (selectedQuotationRef.current !== quoteId) return;

      const values = purchaseOrderFromQuotation(quote, customer);
      form.setValue("customer", values.customer);
      form.setValue("customerAddress", values.customerAddress);
      form.setValue("customerPhone", values.customerPhone);
      form.setValue("customerEmail", values.customerEmail);
      if (values.currency) form.setValue("currency", values.currency);
      if (values.salesRef) form.setValue("salesRef", values.salesRef);
      form.setValue("purchaseOrderType", values.purchaseOrderType);
      if (values.itemDetails.length > 0) {
        replaceItemDetails(values.itemDetails);
      }
      form.clearErrors();

      toast.success(`Details loaded from quotation #${quote.quote_id}`);
    } catch (error) {
      console.error("Failed to fetch quotation", error);
      toast.error(getErrorMessage(error, "Failed to load quotation details"));
    } finally {
      setLoading(false);
    }
  };

  async function onSubmit(data: PurchaseOrderFormValues) {
    try {
      setIsSubmitting(true);

      const poTypeMap: Record<PurchaseOrderType, number> = {
        [PurchaseOrderType.TIEP]: 1,
        [PurchaseOrderType.NON_TIEP]: 2,
        [PurchaseOrderType.MP]: 3,
      };
      const payload: CREATE_PURCHASE_ORDER = {
        quote_id: data.quotationId ? parseInt(data.quotationId) : 0,
        customer_id: data.customer ? parseInt(data.customer) : 0,
        po_type_id: poTypeMap[data.purchaseOrderType] || 1,
        batch_ref: data.batchRef,
        sales_ref: data.salesRef,
        po_date: format(data.poDate, "yyyy-MM-dd HH:mm:ss"),
        TC_E_PR_No: data.tceprNo,
        updated_on: new Date(),
        updated_by: user?.name || "User",
        customer_po: data.customer_po,
        currency: data.currency,
        po_items: data.itemDetails.map((item) => ({
          item_code: item.itemCode ? String(item.itemCode) : "",
          description: item.description,
          quantity: String(item.quantity),
          uom: item.unit,
          price: String(item.price),
        })),
      };

      await purchaseOrderApi.update(Number(id), payload);

      toast.success("Purchase Order Updated", {
        description: `Purchase Order ${data.customer_po} has been updated successfully.`,
      });

      form.reset(baseDefaultValues);
      form.clearErrors();

      // Navigate to purchase order list
      router.push("/purchase-order");
    } catch (error) {
      console.error("Failed to submit PO:", error);
      toast.error("Failed to Update Purchase Order", {
        description: getErrorMessage(
          error,
          "An error occurred while updating the purchase order. Please try again.",
        ),
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  // Helper to render FormField with correct typing
  const renderFormField = <TName extends FieldPath<PurchaseOrderFormValues>>(
    name: TName,
    render: Parameters<
      typeof FormField<PurchaseOrderFormValues, TName>
    >["0"]["render"],
  ) => <FormField control={form.control} name={name} render={render} />;

  useEffect(() => {
    const fetchPurchaseOrder = async () => {
      try {
        setLoading(true);
        const response = await purchaseOrderApi.getById(id);
        if (response.status === 200) {
          const poData = response.data;

          form.reset({
            customer: String(poData.customer.customer_id),
            customerPhone: poData.customer.phone,
            customerAddress: poData.customer.address,
            customerEmail: poData.customer.email,
            customer_po: String(poData.customer_po), // Assuming po_id maps to purchaseOrderNo or similar
            quotationId: String(poData.quote_id),
            tceprNo: poData.TC_E_PR_No,
            purchaseOrderType: poData.po_type_id as PurchaseOrderType,
            batchRef: poData.batch_ref,
            salesRef: poData.sales_ref || "",
            // The stored date as is: new Date() would read it as UTC and move it 5.5 hours on every save
            poDate: poData.po_date ? parseLocalDate(poData.po_date) : new Date(),
            currency: poData.currency || "LKR",
            itemDetails: poData.po_items.map((item) => ({
              item_code: item.itemCode ? String(item.itemCode) : "",
              description: item.description,
              quantity: String(item.quantity),
              unit: Number(item.uom) || 0,
              price: String(item.price),
            })),
          });
        }
      } catch (err) {
        console.error("Failed to fetch purchase order:", err);
        toast.error(getErrorMessage(err, "Failed to load purchase order data"));
      } finally {
        setLoading(false);
        setRecordLoaded(true);
      }
    };

    if (id) {
      fetchPurchaseOrder();
    }
  }, [id, form]);

  if (!canModifyPO) {
    return <RestrictedRouteGuard />;
  }

  return (
    <div className="flex flex-1 flex-col gap-4 p-[24px] pt-0 mt-3">
      {loading && recordLoaded && <FullPageLoader />}
      <PageTitleWithBreadcrumb
        title="Edit Purchase Order Management"
        breadcrumbs={[
          { title: "Dashboard", href: "/dashboard" },
          { title: "Purchase Order Management", href: "/purchase-order" },
        ]}
      />
      {!recordLoaded && <FormSkeleton />}

      <Form {...form}>
        <div className={recordLoaded ? "contents" : "hidden"}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-6  pb-0"
        >
          <div className="grid grid-cols-2 md:grid-cols-2 gap-4">
            <Card
              className={cn(
                "w-full   rounded-xl border-[#E4E8F0] shadow-none flex flex-col",
              )}
            >
              <CardHeader className="flex flex-col gap-[0.5px]">
                <h3 className="mb-1 text-[15px] font-semibold text-[#14213D]">Customer</h3>
                <p className="text-xs text-muted-foreground mb-4">
                  Add your customer details here
                </p>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {renderFormField("customer", ({ field }) => (
                  <FormItem>
                    <FormLabel>Customer</FormLabel>
                    <Combobox
                      items={customer
                        .filter((c) => c.customer_type === "customer")
                        .map((c) => ({
                          value: String(c.customer_id),
                          label: c.company_name,
                        }))}
                      value={field.value || ""}
                      onValueChange={(value) => {
                        field.onChange(value);

                        const selectedCustomer = customer.find(
                          (c) => String(c.customer_id) === value,
                        );

                        if (selectedCustomer) {
                          form.setValue(
                            "customerAddress",
                            selectedCustomer.address,
                          );
                          form.setValue(
                            "customerPhone",
                            selectedCustomer.phone,
                          );
                          form.setValue(
                            "customerEmail",
                            selectedCustomer.email,
                          );
                        }
                      }}
                      placeholder="Select Customer"
                      searchPlaceholder="Search customer..."
                    />
                    <FormMessage />
                  </FormItem>
                ))}
                {renderFormField("customerPhone", ({ field }) => (
                  <FormItem>
                    <FormLabel>Customer Phone</FormLabel>
                    <FormControl>
                      <Input placeholder="Enter Customer Phone" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                ))}
                {renderFormField("customerAddress", ({ field }) => (
                  <FormItem>
                    <FormLabel>Customer Address</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Enter Customer Address"
                        className="resize-none"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                ))}
                {renderFormField("customerEmail", ({ field }) => (
                  <FormItem>
                    <FormLabel>Customer Email</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Enter Customer e-mail address..."
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                ))}
              </CardContent>
            </Card>
            <Card
              className={cn(
                "w-full   rounded-xl border-[#E4E8F0] shadow-none flex flex-col",
              )}
            >
              <CardHeader className="flex flex-col gap-[0.5px]">
                <h3 className="mb-1 text-[15px] font-semibold text-[#14213D]">Purchase Order</h3>
                <p className="text-xs text-muted-foreground mb-4">
                  Add your purchase order details here
                </p>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {renderFormField("customer_po", ({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Purchase Order No <span className="text-red-500">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="Enter Purchase Order No" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                ))}

                {renderFormField("quotationId", ({ field }) => (
                  <FormItem>
                    <FormLabel>Quotation No</FormLabel>
                    <Combobox
                      items={quotationList.map((quote) => ({
                        value: String(quote.quote_id),
                        label: quote.company_name
                          ? `${quote.quote_id} - ${quote.company_name}`
                          : String(quote.quote_id),
                      }))}
                      value={field.value || ""}
                      onValueChange={(value) => {
                        field.onChange(value);
                        populateFromQuotation(value);
                      }}
                      placeholder="Select a Quotation"
                      searchPlaceholder="Search quotation..."
                    />
                    <FormMessage />
                  </FormItem>
                ))}

                <div className="grid grid-cols-2 md:grid-cols-2 gap-4">
                  {renderFormField("purchaseOrderType", ({ field }) => {
                    const poTypeLabels: Record<PurchaseOrderType, string> = {
                      [PurchaseOrderType.TIEP]: "TIEP",
                      [PurchaseOrderType.NON_TIEP]: "NON-TIEP",
                      [PurchaseOrderType.MP]: "MP",
                    };
                    return (
                      <FormItem>
                        <FormLabel>
                          Purchase Order Type{" "}
                          <span className="text-red-500">*</span>
                        </FormLabel>
                        <RadioGroup
                          value={String(field.value)}
                          onValueChange={(val) =>
                            field.onChange(Number(val) as PurchaseOrderType)
                          }
                          className="flex gap-4"
                        >
                          {Object.values(PurchaseOrderType)
                            .filter(
                              (v): v is PurchaseOrderType =>
                                typeof v === "number",
                            )
                            .map((type) => (
                              <div
                                key={type}
                                className="flex items-center gap-2"
                              >
                                <RadioGroupItem
                                  value={String(type)}
                                  id={String(type)}
                                />
                                <Label htmlFor={String(type)}>
                                  {poTypeLabels[type]}
                                </Label>
                              </div>
                            ))}
                        </RadioGroup>
                        <FormMessage />
                      </FormItem>
                    );
                  })}
                  {renderFormField("tceprNo", ({ field }) => (
                    <FormItem>
                      <FormLabel>TC/E/PR/No</FormLabel>
                      <FormControl>
                        <Input placeholder="Enter TC/E/PR/No" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  ))}
                </div>
                <div className="grid grid-cols-2 md:grid-cols-2 gap-4">
                  {renderFormField("batchRef", ({ field }) => (
                    <FormItem>
                      <FormLabel>Batch Ref</FormLabel>
                      <FormControl>
                        <Input placeholder="Enter Batch Ref" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  ))}
                  {renderFormField("salesRef", ({ field }) => (
                    <FormItem>
                      <FormLabel>Marketing Person</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}
                      >
                        <FormControl>
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Select contact person" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {userList.map((cp, idx) => (
                            <SelectItem key={idx} value={cp.name}>
                              {cp.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  ))}
                </div>

                <div className="grid grid-cols-2 md:grid-cols-2 gap-4">
                  {renderFormField("poDate", ({ field }) => (
                    <FormItem>
                      <FormLabel>
                        PO Date <span className="text-red-500">*</span>
                      </FormLabel>
                      <Popover>
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button
                              variant={"outline"}
                              className={cn(
                                "w-full pl-3 text-left font-normal",
                                !field.value && "text-muted-foreground",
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
                            captionLayout="dropdown"
                          />
                        </PopoverContent>
                      </Popover>
                      <FormMessage />
                    </FormItem>
                  ))}

                  {renderFormField("currency", ({ field }) => (
                    <FormItem>
                      <FormLabel>Currency</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}
                      >
                        <FormControl>
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Select Currency" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="LKR">🇱🇰 LKR</SelectItem>
                          <SelectItem value="USD">🇺🇸 USD</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card
            className={cn(
              "w-full   rounded-xl border-[#E4E8F0] shadow-none flex flex-col",
            )}
          >
            <CardHeader className="flex flex-col gap-[0.5px]">
              <h3 className="mb-1 text-[15px] font-semibold text-[#14213D]">Item Details</h3>
              <p className="text-xs text-muted-foreground mb-4">
                Add your Item Details here
              </p>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    appendItemDetails({
                      itemCode: "",
                      description: "",
                      quantity: "",
                      unit: 0,
                      price: "",
                    })
                  }
                >
                  <PlusIcon />
                  Add More
                </Button>
              </div>
              <div>
                {itemDetailsFields.map((item, index) => (
                  <div
                    key={item.id}
                    className="grid grid-cols-[1fr_auto] gap-2 mb-2 items-start"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-5 gap-4 flex-1">
                      {renderFormField(
                        `itemDetails.${index}.itemCode`,
                        ({ field }) => {
                          const groupedItems = Object.values(PRODUCT_TYPES).map(
                            (type) => ({
                              value: type,
                              label: type,
                            }),
                          );

                          return (
                            <FormItem>
                              <FormLabel>Item Type</FormLabel>
                              <Combobox
                                items={groupedItems}
                                value={field.value || ""}
                                onValueChange={(value) => field.onChange(value)}
                                placeholder="Select Item"
                                searchPlaceholder="Search item..."
                              />
                              <FormMessage />
                            </FormItem>
                          );
                        }
                      )}
                      {renderFormField(
                        `itemDetails.${index}.description`,
                        ({ field }) => (
                          <FormItem>
                            <FormLabel>
                              Description{" "}
                              <span className="text-red-500">*</span>
                            </FormLabel>
                            <FormControl>
                              <Input
                                placeholder="Enter Description"
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        ),
                      )}
                      {renderFormField(
                        `itemDetails.${index}.quantity`,
                        ({ field }) => (
                          <FormItem>
                            <FormLabel>
                              Quantity <span className="text-red-500">*</span>
                            </FormLabel>
                            <FormControl>
                              <Input
                                type="number" step="any"
                                min={0}
                                placeholder="Enter Quantity"
                                value={field.value}
                                onChange={(e) => field.onChange(e.target.value)}
                                onBlur={field.onBlur}
                                name={field.name}
                                ref={field.ref}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        ),
                      )}
                      {renderFormField(
                        `itemDetails.${index}.unit`,
                        ({ field }) => (
                          <FormItem>
                            <FormLabel>
                              Unit <span className="text-red-500">*</span>
                            </FormLabel>
                            <FormControl>
                              <Input
                                type="number" step="any"
                                min={0}
                                placeholder="Enter Unit"
                                value={field.value || ""}
                                onChange={(e) =>
                                  field.onChange(Number(e.target.value))
                                }
                                onBlur={field.onBlur}
                                name={field.name}
                                ref={field.ref}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        ),
                      )}
                      {renderFormField(
                        `itemDetails.${index}.price`,
                        ({ field }) => (
                          <FormItem>
                            <FormLabel>
                              Price <span className="text-red-500">*</span>
                            </FormLabel>
                            <FormControl>
                              <Input
                                type="number" step="any"
                                min={0}
                                placeholder="Enter Price"
                                value={field.value}
                                onChange={(e) => field.onChange(e.target.value)}
                                onBlur={field.onBlur}
                                name={field.name}
                                ref={field.ref}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        ),
                      )}
                    </div>
                    <div className="flex space-x-2 items-start pt-5">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => { }}
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        onClick={() => removeItemDetails(index)}
                        disabled={itemDetailsFields.length <= 1} // Disable if only one item
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
          <div className="flex items-center justify-end gap-[16px] sm:justify-end w-full mt-6">
            <Button
              size="lg"
              variant="outline"
              type="button"
              onClick={() => router.push("/purchase-order")}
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
                  Updating...
                </>
              ) : (
                "Update"
              )}
            </Button>
          </div>
        </form>
        </div>
      </Form>
    </div>
  );
}

export default EditPurchaseOrder;
