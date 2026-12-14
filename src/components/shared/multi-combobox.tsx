"use client";

import * as React from "react";
import { Check, ChevronsUpDown } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FormControl } from "@/components/ui/form";

interface Item {
  value: string;
  label: string;
}

/**
 * A searchable dropdown where several options can be ticked. Nothing ticked means "all",
 * shown as the placeholder. Stays open while picking.
 */
export function MultiCombobox({
  items,
  value,
  onValueChange,
  placeholder = "All",
  searchPlaceholder = "Search...",
  emptyMessage = "Nothing found.",
  className,
}: {
  items: Item[];
  value: string[] | undefined;
  onValueChange: (value: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const selected = value ?? [];

  const toggle = (v: string) =>
    onValueChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);

  const summary =
    selected.length === 0
      ? placeholder
      : selected.length === 1
        ? items.find((i) => i.value === selected[0])?.label ?? selected[0]
        : `${selected.length} selected`;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <FormControl>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className={cn("w-full justify-between font-normal", className)}
          >
            <span className={cn("truncate", selected.length === 0 && "text-muted-foreground")}>{summary}</span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </FormControl>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[220px] p-0" align="start">
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>{emptyMessage}</CommandEmpty>
            <div style={{ maxHeight: "240px", overflowY: "auto" }} onWheel={(e) => e.stopPropagation()}>
              <CommandGroup>
                {items.map((item) => (
                  <CommandItem key={item.value} value={item.label} onSelect={() => toggle(item.value)}>
                    <Check className={cn("mr-2 h-4 w-4", selected.includes(item.value) ? "opacity-100" : "opacity-0")} />
                    {item.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </div>
            {selected.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem onSelect={() => onValueChange([])} className="justify-center text-sm">
                    Clear ({placeholder.toLowerCase()})
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
