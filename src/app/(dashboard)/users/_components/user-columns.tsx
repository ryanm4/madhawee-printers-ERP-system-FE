import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ColumnDef } from "@tanstack/react-table";
import { MoreHorizontal, PencilIcon } from "lucide-react";
import { ArrowUpDown } from "lucide-react";
import { GET_ALL_USER } from "@/modules/users/types";

interface UserTableActions {
  onEdit: (user: GET_ALL_USER) => void;
  /** Role key → name, for showing custom roles by name */
  roleNames?: Record<string, string>;
}

export const userColumns = (
  actions: UserTableActions
): ColumnDef<GET_ALL_USER>[] => [
  {
    accessorKey: "id",
    header: ({ column }) => {
      return (
        <Button
          variant="ghost"
          onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        >
          User ID
          <ArrowUpDown className="ml-2 h-4 w-4" />
        </Button>
      );
    },
  },
  {
    accessorKey: "name",
    header: "Full Name",
  },

  {
    accessorKey: "email",
    header: "User email",
  },
  {
    accessorKey: "phone",
    header: "Phone",
    cell: ({ row }) => row.original.phone || "-",
  },
  {
    accessorKey: "user_role",
    header: "User Role",
    cell: ({ row }) => {
      const key = (row.original.user_role ?? "").toUpperCase().trim();
      return actions.roleNames?.[key] ?? row.original.user_role;
    },
  },
  {
    accessorKey: "created_on",
    header: "Created On",
  },
  {
    accessorKey: "updated_on",
    header: "Updated On",
  },
  {
    id: "actions",
    enableHiding: false,
    cell: ({ row }) => {
      const user = row.original;

      return (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-8 w-8 p-0">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => actions.onEdit(user)}>
              <PencilIcon className="mr-2 h-4 w-4" />
              Edit User
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      );
    },
  },
];
