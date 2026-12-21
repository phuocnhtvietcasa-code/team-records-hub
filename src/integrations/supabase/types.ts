export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      employees: {
        Row: {
          code: string
          created_at: string
          department: string
          full_name: string
          id: string
          monthly_target: number
          position: string
          team: string
          team_role: string
          user_id: string | null
        }
        Insert: {
          code: string
          created_at?: string
          department?: string
          full_name: string
          id?: string
          monthly_target?: number
          position?: string
          team?: string
          team_role?: string
          user_id?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          department?: string
          full_name?: string
          id?: string
          monthly_target?: number
          position?: string
          team?: string
          team_role?: string
          user_id?: string | null
        }
        Relationships: []
      }
      kpi_targets: {
        Row: {
          amount: number
          created_at: string
          employee_id: string | null
          id: string
          period: string
          period_no: number
          target_year: number
        }
        Insert: {
          amount?: number
          created_at?: string
          employee_id?: string | null
          id?: string
          period: string
          period_no?: number
          target_year: number
        }
        Update: {
          amount?: number
          created_at?: string
          employee_id?: string | null
          id?: string
          period?: string
          period_no?: number
          target_year?: number
        }
        Relationships: [
          {
            foreignKeyName: "kpi_targets_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_reads: {
        Row: {
          notification_id: string
          read_at: string
          user_id: string
        }
        Insert: {
          notification_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          notification_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_reads_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          detail: string
          employee_id: string | null
          id: string
          kind: string
          notif_date: string
          record_id: string | null
          title: string
        }
        Insert: {
          created_at?: string
          detail?: string
          employee_id?: string | null
          id?: string
          kind: string
          notif_date?: string
          record_id?: string | null
          title: string
        }
        Update: {
          created_at?: string
          detail?: string
          employee_id?: string | null
          id?: string
          kind?: string
          notif_date?: string
          record_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "sales_records"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_records: {
        Row: {
          accessories: number
          created_at: string
          created_by: string | null
          customer: string
          debt_status: string
          deposit: number
          discount: number
          due_date: string
          employee_id: string
          gross: number
          id: string
          kts_commission: number
          nature: string
          payment_amount: number
          project: string
          project_cost: number
          record_date: string
          vat: number
          voucher_no: string
        }
        Insert: {
          accessories?: number
          created_at?: string
          created_by?: string | null
          customer?: string
          debt_status?: string
          deposit?: number
          discount?: number
          due_date?: string
          employee_id: string
          gross?: number
          id?: string
          kts_commission?: number
          nature?: string
          payment_amount?: number
          project?: string
          project_cost?: number
          record_date?: string
          vat?: number
          voucher_no: string
        }
        Update: {
          accessories?: number
          created_at?: string
          created_by?: string | null
          customer?: string
          debt_status?: string
          deposit?: number
          discount?: number
          due_date?: string
          employee_id?: string
          gross?: number
          id?: string
          kts_commission?: number
          nature?: string
          payment_amount?: number
          project?: string
          project_cost?: number
          record_date?: string
          vat?: number
          voucher_no?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_deposits: {
        Row: {
          amount: number
          created_at: string
          customer_name: string
          deposit_date: string
          id: string
          note: string
          normalized_key: string
          project_name: string
          refunded_amount: number
          staff_id: string | null
          staff_name: string
          updated_at: string
        }
        Insert: {
          amount?: number
          created_at?: string
          customer_name?: string
          deposit_date?: string
          id?: string
          note?: string
          project_name?: string
          refunded_amount?: number
          staff_id?: string | null
          staff_name?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          customer_name?: string
          deposit_date?: string
          id?: string
          note?: string
          project_name?: string
          refunded_amount?: number
          staff_id?: string | null
          staff_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_deposits_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      deposit_allocations: {
        Row: {
          applied_amount: number
          created_at: string
          deposit_id: string
          id: string
          sales_record_id: string
          updated_at: string
        }
        Insert: {
          applied_amount?: number
          created_at?: string
          deposit_id: string
          id?: string
          sales_record_id: string
          updated_at?: string
        }
        Update: {
          applied_amount?: number
          created_at?: string
          deposit_id?: string
          id?: string
          sales_record_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deposit_allocations_deposit_id_fkey"
            columns: ["deposit_id"]
            isOneToOne: false
            referencedRelation: "customer_deposits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deposit_allocations_sales_record_id_fkey"
            columns: ["sales_record_id"]
            isOneToOne: false
            referencedRelation: "sales_records"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_delete_user: { Args: { _user_id: string }; Returns: undefined }
      admin_link_employee: {
        Args: { _employee_id: string; _user_id: string }
        Returns: undefined
      }
      admin_list_users: {
        Args: never
        Returns: {
          email: string
          employee_id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }[]
      }
      admin_reset_password: {
        Args: { _password: string; _user_id: string }
        Returns: undefined
      }
      admin_set_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: undefined
      }
      can_read_employee: { Args: { _employee_id: string }; Returns: boolean }
      current_employee_id: { Args: never; Returns: string }
      generate_daily_notifications: { Args: never; Returns: undefined }
      replace_deposit_allocations: {
        Args: { _allocations: Json; _sales_record_id: string }
        Returns: undefined
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_manager_or_admin: { Args: { _user_id: string }; Returns: boolean }
    }
    Enums: {
      app_role: "admin" | "manager" | "staff" | "director"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "manager", "staff", "director"],
    },
  },
} as const
