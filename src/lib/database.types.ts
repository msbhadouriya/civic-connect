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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      ai_analysis_logs: {
        Row: {
          analysis_status: Database["public"]["Enums"]["ai_analysis_status"]
          analysis_type: string
          complaint_id: string
          confidence_score: number | null
          created_at: string
          detected_category: string | null
          error_message: string | null
          id: string
          model_name: string | null
          processing_time_ms: number | null
          response_metadata: NonNullable<Json>
          suggested_priority:
            | Database["public"]["Enums"]["complaint_priority"]
            | null
          verification_result: string | null
        }
        ComputedFields: never
        Insert: {
          analysis_status?: Database["public"]["Enums"]["ai_analysis_status"]
          analysis_type: string
          complaint_id: string
          confidence_score?: number | null
          created_at?: string
          detected_category?: string | null
          error_message?: string | null
          id?: string
          model_name?: string | null
          processing_time_ms?: number | null
          response_metadata?: NonNullable<Json>
          suggested_priority?:
            | Database["public"]["Enums"]["complaint_priority"]
            | null
          verification_result?: string | null
        }
        Update: {
          analysis_status?: Database["public"]["Enums"]["ai_analysis_status"]
          analysis_type?: string
          complaint_id?: string
          confidence_score?: number | null
          created_at?: string
          detected_category?: string | null
          error_message?: string | null
          id?: string
          model_name?: string | null
          processing_time_ms?: number | null
          response_metadata?: NonNullable<Json>
          suggested_priority?:
            | Database["public"]["Enums"]["complaint_priority"]
            | null
          verification_result?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_analysis_logs_complaint_id_fkey"
            columns: ["complaint_id"]
            isOneToOne: false
            referencedRelation: "complaints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_analysis_logs_detected_category_fkey"
            columns: ["detected_category"]
            isOneToOne: false
            referencedRelation: "complaint_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      complaint_categories: {
        Row: {
          created_at: string
          description: string | null
          icon: string | null
          id: string
          is_active: boolean
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      complaint_media: {
        Row: {
          captured_at: string | null
          complaint_id: string
          created_at: string
          evidence_type: Database["public"]["Enums"]["evidence_type"]
          file_size: number
          height: number | null
          id: string
          media_type: string
          mime_type: string
          storage_path: string
          uploaded_by: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          captured_at?: string | null
          complaint_id: string
          created_at?: string
          evidence_type: Database["public"]["Enums"]["evidence_type"]
          file_size: number
          height?: number | null
          id?: string
          media_type: string
          mime_type: string
          storage_path: string
          uploaded_by: string
          width?: number | null
        }
        Update: {
          captured_at?: string | null
          complaint_id?: string
          created_at?: string
          evidence_type?: Database["public"]["Enums"]["evidence_type"]
          file_size?: number
          height?: number | null
          id?: string
          media_type?: string
          mime_type?: string
          storage_path?: string
          uploaded_by?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "complaint_media_complaint_id_fkey"
            columns: ["complaint_id"]
            isOneToOne: false
            referencedRelation: "complaints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaint_media_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      complaint_status_history: {
        Row: {
          changed_by: string | null
          complaint_id: string
          created_at: string
          id: string
          new_status: Database["public"]["Enums"]["complaint_status"]
          previous_status:
            | Database["public"]["Enums"]["complaint_status"]
            | null
          remarks: string | null
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          complaint_id: string
          created_at?: string
          id?: string
          new_status: Database["public"]["Enums"]["complaint_status"]
          previous_status?:
            | Database["public"]["Enums"]["complaint_status"]
            | null
          remarks?: string | null
        }
        Update: {
          changed_by?: string | null
          complaint_id?: string
          created_at?: string
          id?: string
          new_status?: Database["public"]["Enums"]["complaint_status"]
          previous_status?:
            | Database["public"]["Enums"]["complaint_status"]
            | null
          remarks?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "complaint_status_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaint_status_history_complaint_id_fkey"
            columns: ["complaint_id"]
            isOneToOne: false
            referencedRelation: "complaints"
            referencedColumns: ["id"]
          },
        ]
      }
      complaint_supports: {
        Row: {
          citizen_id: string
          complaint_id: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          citizen_id: string
          complaint_id: string
          created_at?: string
          id?: string
        }
        Update: {
          citizen_id?: string
          complaint_id?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "complaint_supports_citizen_id_fkey"
            columns: ["citizen_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaint_supports_complaint_id_fkey"
            columns: ["complaint_id"]
            isOneToOne: false
            referencedRelation: "complaints"
            referencedColumns: ["id"]
          },
        ]
      }
      complaints: {
        Row: {
          category_id: string
          citizen_id: string
          complaint_number: string
          created_at: string
          creation_key_at: string | null
          creation_key_hash: string | null
          creation_payload_hash: string | null
          department_id: string | null
          description: string
          duplicate_of: string | null
          id: string
          is_public: boolean
          jurisdiction_id: string | null
          landmark: string | null
          latitude: number | null
          location: unknown
          location_address: string | null
          longitude: number | null
          priority: Database["public"]["Enums"]["complaint_priority"]
          public_latitude: number | null
          public_location: unknown
          public_longitude: number | null
          public_summary: string | null
          reported_at: string
          resolution_cycle_id: string | null
          resolved_at: string | null
          routing_status: Database["public"]["Enums"]["complaint_routing_status"]
          status: Database["public"]["Enums"]["complaint_status"]
          submitted_at: string
          title: string
          updated_at: string
          verification_status: Database["public"]["Enums"]["complaint_verification_status"]
        }
        ComputedFields: never
        Insert: {
          category_id: string
          citizen_id: string
          complaint_number?: string
          created_at?: string
          creation_key_at?: string | null
          creation_key_hash?: string | null
          creation_payload_hash?: string | null
          department_id?: string | null
          description: string
          duplicate_of?: string | null
          id?: string
          is_public?: boolean
          jurisdiction_id?: string | null
          landmark?: string | null
          latitude?: number | null
          location?: never
          location_address?: string | null
          longitude?: number | null
          priority?: Database["public"]["Enums"]["complaint_priority"]
          public_latitude?: number | null
          public_location?: never
          public_longitude?: number | null
          public_summary?: string | null
          reported_at?: string
          resolution_cycle_id?: string | null
          resolved_at?: string | null
          routing_status?: Database["public"]["Enums"]["complaint_routing_status"]
          status?: Database["public"]["Enums"]["complaint_status"]
          submitted_at?: string
          title: string
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["complaint_verification_status"]
        }
        Update: {
          category_id?: string
          citizen_id?: string
          complaint_number?: string
          created_at?: string
          creation_key_at?: string | null
          creation_key_hash?: string | null
          creation_payload_hash?: string | null
          department_id?: string | null
          description?: string
          duplicate_of?: string | null
          id?: string
          is_public?: boolean
          jurisdiction_id?: string | null
          landmark?: string | null
          latitude?: number | null
          location?: never
          location_address?: string | null
          longitude?: number | null
          priority?: Database["public"]["Enums"]["complaint_priority"]
          public_latitude?: number | null
          public_location?: never
          public_longitude?: number | null
          public_summary?: string | null
          reported_at?: string
          resolution_cycle_id?: string | null
          resolved_at?: string | null
          routing_status?: Database["public"]["Enums"]["complaint_routing_status"]
          status?: Database["public"]["Enums"]["complaint_status"]
          submitted_at?: string
          title?: string
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["complaint_verification_status"]
        }
        Relationships: [
          {
            foreignKeyName: "complaints_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "complaint_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaints_citizen_id_fkey"
            columns: ["citizen_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaints_department_id_jurisdiction_id_fkey"
            columns: ["department_id", "jurisdiction_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id", "jurisdiction_id"]
          },
          {
            foreignKeyName: "complaints_duplicate_of_fkey"
            columns: ["duplicate_of"]
            isOneToOne: false
            referencedRelation: "complaints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaints_jurisdiction_id_fkey"
            columns: ["jurisdiction_id"]
            isOneToOne: false
            referencedRelation: "jurisdictions"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          created_at: string
          department_code: string
          description: string | null
          id: string
          is_active: boolean
          jurisdiction_id: string
          name: string
          official_email: string | null
          official_phone: string | null
          official_website: string | null
          routing_approval_source: string | null
          routing_approved_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department_code: string
          description?: string | null
          id?: string
          is_active?: boolean
          jurisdiction_id: string
          name: string
          official_email?: string | null
          official_phone?: string | null
          official_website?: string | null
          routing_approval_source?: string | null
          routing_approved_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          department_code?: string
          description?: string | null
          id?: string
          is_active?: boolean
          jurisdiction_id?: string
          name?: string
          official_email?: string | null
          official_phone?: string | null
          official_website?: string | null
          routing_approval_source?: string | null
          routing_approved_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "departments_jurisdiction_id_fkey"
            columns: ["jurisdiction_id"]
            isOneToOne: false
            referencedRelation: "jurisdictions"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback: {
        Row: {
          citizen_id: string
          comments: string | null
          complaint_id: string
          created_at: string
          id: string
          rating: number | null
          reopen_reason: string | null
          reopen_requested: boolean
          resolution_confirmed: boolean
          resolution_cycle_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          citizen_id: string
          comments?: string | null
          complaint_id: string
          created_at?: string
          id?: string
          rating?: number | null
          reopen_reason?: string | null
          reopen_requested?: boolean
          resolution_confirmed?: boolean
          resolution_cycle_id?: string | null
          updated_at?: string
        }
        Update: {
          citizen_id?: string
          comments?: string | null
          complaint_id?: string
          created_at?: string
          id?: string
          rating?: number | null
          reopen_reason?: string | null
          reopen_requested?: boolean
          resolution_confirmed?: boolean
          resolution_cycle_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedback_citizen_id_fkey"
            columns: ["citizen_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_complaint_id_citizen_id_fkey"
            columns: ["complaint_id", "citizen_id"]
            isOneToOne: false
            referencedRelation: "complaints"
            referencedColumns: ["id", "citizen_id"]
          },
        ]
      }
      jurisdictions: {
        Row: {
          boundary: unknown
          boundary_imported_at: string | null
          boundary_license: string | null
          boundary_original_crs: string | null
          boundary_source: string | null
          boundary_source_url: string | null
          boundary_verification_status: string
          boundary_verified_at: string | null
          boundary_version: string | null
          city: string | null
          created_at: string
          district: string | null
          id: string
          is_active: boolean
          jurisdiction_type: string
          name: string
          parent_jurisdiction_id: string | null
          state: string | null
          updated_at: string
          ward_number: string | null
        }
        ComputedFields: never
        Insert: {
          boundary?: unknown
          boundary_imported_at?: string | null
          boundary_license?: string | null
          boundary_original_crs?: string | null
          boundary_source?: string | null
          boundary_source_url?: string | null
          boundary_verification_status?: string
          boundary_verified_at?: string | null
          boundary_version?: string | null
          city?: string | null
          created_at?: string
          district?: string | null
          id?: string
          is_active?: boolean
          jurisdiction_type: string
          name: string
          parent_jurisdiction_id?: string | null
          state?: string | null
          updated_at?: string
          ward_number?: string | null
        }
        Update: {
          boundary?: unknown
          boundary_imported_at?: string | null
          boundary_license?: string | null
          boundary_original_crs?: string | null
          boundary_source?: string | null
          boundary_source_url?: string | null
          boundary_verification_status?: string
          boundary_verified_at?: string | null
          boundary_version?: string | null
          city?: string | null
          created_at?: string
          district?: string | null
          id?: string
          is_active?: boolean
          jurisdiction_type?: string
          name?: string
          parent_jurisdiction_id?: string | null
          state?: string | null
          updated_at?: string
          ward_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "jurisdictions_parent_jurisdiction_id_fkey"
            columns: ["parent_jurisdiction_id"]
            isOneToOne: false
            referencedRelation: "jurisdictions"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          complaint_id: string | null
          created_at: string
          event_key: string | null
          id: string
          is_read: boolean
          message: string
          notification_type: string
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          complaint_id?: string | null
          created_at?: string
          event_key?: string | null
          id?: string
          is_read?: boolean
          message: string
          notification_type: string
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          complaint_id?: string | null
          created_at?: string
          event_key?: string | null
          id?: string
          is_read?: boolean
          message?: string
          notification_type?: string
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_complaint_id_fkey"
            columns: ["complaint_id"]
            isOneToOne: false
            referencedRelation: "complaints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_status: Database["public"]["Enums"]["civic_account_status"]
          address: string | null
          avatar_path: string | null
          city: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          notification_preferences: NonNullable<Json>
          phone: string | null
          postal_code: string | null
          preferred_latitude: number | null
          preferred_location: unknown
          preferred_longitude: number | null
          role: Database["public"]["Enums"]["civic_role"]
          state: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_status?: Database["public"]["Enums"]["civic_account_status"]
          address?: string | null
          avatar_path?: string | null
          city?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          notification_preferences?: NonNullable<Json>
          phone?: string | null
          postal_code?: string | null
          preferred_latitude?: number | null
          preferred_location?: never
          preferred_longitude?: number | null
          role?: Database["public"]["Enums"]["civic_role"]
          state?: string | null
          updated_at?: string
        }
        Update: {
          account_status?: Database["public"]["Enums"]["civic_account_status"]
          address?: string | null
          avatar_path?: string | null
          city?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          notification_preferences?: NonNullable<Json>
          phone?: string | null
          postal_code?: string | null
          preferred_latitude?: number | null
          preferred_location?: never
          preferred_longitude?: number | null
          role?: Database["public"]["Enums"]["civic_role"]
          state?: string | null
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      civic_admin_media_owner: { Args: { case_id: string; media: string }; Returns: string | null }
      civic_admin_field_review: {
        Args: { reference:string; operation?:string; expected?:string; detail?:string; notes?:string; supervisor_name?:string; photo_path?:string; before_id?:string }
        Returns: Json
      }
      civic_admin_case_review: {
        Args: { reference: string; operation?: string; expected?: string; detail?: string; notes?: string }
        Returns: Json
      }
      civic_admin_review: {
        Args: { reference: string; operation?: string; expected?: string; detail?: string }
        Returns: Json
      }
      civic_review_state: { Args: { case_id: string }; Returns: Json }
      civic_admin_complaint_preview: {
        Args: {
          overview: boolean
          page_offset: number
          search_query: string
          status_filter: string | null
        }
        Returns: Json
      }
      calculate_distance_meters: {
        Args: {
          p_first_latitude: number
          p_first_longitude: number
          p_second_latitude: number
          p_second_longitude: number
        }
        Returns: number
      }
      civic_avatar_may_delete: {
        Args: { object_path: string }
        Returns: boolean
      }
      civic_avatar_path_matches: {
        Args: { citizen: string; object_path: string }
        Returns: boolean
      }
      civic_citizen_support: {
        Args: { case_id: string; supported?: boolean }
        Returns: {
          support_count: number
          viewer_supports: boolean
        }[]
      }
      civic_complaint_routing: {
        Args: { case_id: string }
        Returns: {
          department_id: string
          department_name: string
          reason: string
          state: string
        }[]
      }
      civic_complaint_routing_history: {
        Args: { case_id: string; p_limit?: number; p_offset?: number }
        Returns: {
          created_at: string
          id: string
          reason: string
          state: string
        }[]
      }
      civic_create_complaint: {
        Args: {
          p_category_id: string
          p_description: string
          p_idempotency_key: string
          p_landmark?: string
          p_latitude?: number
          p_location_address?: string
          p_longitude?: number
          p_title: string
        }
        Returns: {
          category_id: string
          complaint_number: string
          created_at: string
          id: string
          replayed: boolean
          status: Database["public"]["Enums"]["complaint_status"]
          title: string
        }[]
      }
      civic_own_photo: { Args: { photo_hash: string }; Returns: string | null }
      civic_submit_photo_report: {
        Args: Database["public"]["Functions"]["civic_create_reviewed_complaint"]["Args"] & { p_photo_hash: string }
        Returns: Database["public"]["Functions"]["civic_create_reviewed_complaint"]["Returns"]
      }
      civic_create_reviewed_complaint: {
        Args: Database["public"]["Functions"]["civic_create_complaint"]["Args"] & {
          p_priority?: Database["public"]["Enums"]["complaint_priority"]
          p_duplicate_acknowledged?: boolean
        }
        Returns: (Database["public"]["Functions"]["civic_create_complaint"]["Returns"][number] & {
          potential_duplicate: boolean
        })[]
      }
      civic_report_duplicate_candidates: {
        Args: { p_category_id: string; p_latitude: number; p_longitude: number; p_description: string }
        Returns: { id: string; reference: string; summary: string; status: Database["public"]["Enums"]["complaint_status"] }[]
      }
      civic_department_directory: {
        Args: {
          p_category?: string
          p_jurisdiction?: string
          p_limit?: number
          p_offset?: number
        }
        Returns: {
          id: string
          jurisdiction_id: string
          name: string
        }[]
      }
      civic_finalize_evidence: {
        Args: {
          actor_id: string
          case_id: string
          confirmed_hash: string
          operation: string
        }
        Returns: string
      }
      civic_flag_evidence_recovery: {
        Args: { actor_id: string; case_id: string; operation: string }
        Returns: undefined
      }
      civic_geo_complaint_jurisdiction: {
        Args: { case_id: string }
        Returns: {
          jurisdiction_id: string
          jurisdiction_name: string
          result: string
        }[]
      }
      civic_geo_distance: {
        Args: {
          destination_lat: number
          destination_lng: number
          origin_lat: number
          origin_lng: number
        }
        Returns: number
      }
      civic_geo_point: {
        Args: { latitude: number; longitude: number }
        Returns: unknown
      }
      civic_geo_public_candidates: {
        Args: { case_id: string }
        Returns: {
          assessment: string
          category_id: string
          public_id: string
        }[]
      }
      civic_inspect_evidence_recovery: {
        Args: { max_rows?: number }
        Returns: {
          object_present: boolean
          operation_id: string
          operation_state: string
          referenced: boolean
        }[]
      }
      civic_mark_notifications_read: {
        Args: { p_notification_id?: string }
        Returns: number
      }
      civic_public_issues: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: {
          approximate_latitude: number
          approximate_longitude: number
          category_id: string
          complaint_id: string
          reporting_date: string
          status: Database["public"]["Enums"]["complaint_status"]
          summary: string
          support_count: number
        }[]
      }
      civic_public_nearby_issues: {
        Args: {
          p_latitude: number
          p_limit?: number
          p_longitude: number
          p_offset?: number
          p_radius_metres?: number
        }
        Returns: {
          approximate_latitude: number
          approximate_longitude: number
          category_id: string
          complaint_id: string
          reporting_date: string
          status: Database["public"]["Enums"]["complaint_status"]
          summary: string
          support_count: number
        }[]
      }
      civic_reopen_complaint: {
        Args: { p_complaint_id: string; p_reason: string }
        Returns: string
      }
      civic_reopen_once: {
        Args: { case_id: string; operation: string; reason: string }
        Returns: string
      }
      civic_reserve_evidence: {
        Args: {
          actor_id: string
          case_id: string
          derivative_hash: string
          derivative_size: number
          kind: Database["public"]["Enums"]["evidence_type"]
          out_height: number
          out_width: number
          request_key: string
          source_hash: string
          source_height: number
          source_mime: string
          source_size: number
          source_width: number
        }
        Returns: {
          bucket: string
          media: string
          object_path: string
          operation_id: string
          operation_state: string
        }[]
      }
      civic_resolve_evidence_download: {
        Args: { actor_id: string; case_id: string; media: string }
        Returns: {
          bucket: string
          file_size: number
          mime_type: string
          object_path: string
          processed_hash: string
        }[]
      }
      civic_set_avatar: {
        Args: { expected_path?: string; new_path?: string }
        Returns: boolean
      }
      civic_set_complaint_support: {
        Args: { p_complaint_id: string; p_supported: boolean }
        Returns: boolean
      }
      civic_submit_feedback: {
        Args: {
          p_comments?: string
          p_complaint_id: string
          p_rating: number
          p_resolution_confirmed?: boolean
        }
        Returns: string
      }
      civic_submit_feedback_once: {
        Args: {
          p_comments?: string
          p_complaint_id: string
          p_rating: number
          p_resolution_confirmed?: boolean
        }
        Returns: string
      }
      civic_transition_complaint: {
        Args: {
          p_complaint_id: string
          p_expected: Database["public"]["Enums"]["complaint_status"]
          p_next: Database["public"]["Enums"]["complaint_status"]
        }
        Returns: boolean
      }
      find_duplicate_candidates: {
        Args: {
          p_category_id: string
          p_exclude_complaint_id?: string
          p_latitude: number
          p_limit?: number
          p_longitude: number
          p_radius_metres?: number
          p_reported_from?: string
          p_reported_to?: string
        }
        Returns: {
          category_id: string
          complaint_id: string
          distance_metres: number
          reported_at: string
          status: Database["public"]["Enums"]["complaint_status"]
        }[]
      }
      find_nearby_complaints: {
        Args: {
          p_category_id?: string
          p_latitude: number
          p_limit?: number
          p_longitude: number
          p_offset?: number
          p_radius_metres?: number
          p_status?: Database["public"]["Enums"]["complaint_status"]
        }
        Returns: {
          approximate_latitude: number
          approximate_longitude: number
          category_id: string
          complaint_id: string
          distance_metres: number
          status: Database["public"]["Enums"]["complaint_status"]
        }[]
      }
      identify_jurisdiction: {
        Args: {
          p_jurisdiction_type?: string
          p_latitude: number
          p_longitude: number
        }
        Returns: {
          boundary_verification_status: string
          hierarchy_depth: number
          jurisdiction_id: string
          jurisdiction_type: string
          name: string
          parent_jurisdiction_id: string
        }[]
      }
    }
    Enums: {
      ai_analysis_status: "pending" | "processing" | "completed" | "failed"
      civic_account_status: "active" | "suspended" | "disabled"
      civic_role: "citizen" | "admin"
      complaint_priority: "low" | "medium" | "high" | "critical"
      complaint_routing_status: "unassigned" | "pending" | "assigned" | "failed"
      complaint_status:
        | "submitted"
        | "pending"
        | "in_progress"
        | "resolved"
        | "reopened"
        | "rejected"
      complaint_verification_status:
        | "unverified"
        | "pending"
        | "verified"
        | "rejected"
      evidence_type:
        | "initial_report"
        | "additional_evidence"
        | "resolution_evidence"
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
      ai_analysis_status: ["pending", "processing", "completed", "failed"],
      civic_account_status: ["active", "suspended", "disabled"],
      civic_role: ["citizen", "admin"],
      complaint_priority: ["low", "medium", "high", "critical"],
      complaint_routing_status: ["unassigned", "pending", "assigned", "failed"],
      complaint_status: [
        "submitted",
        "pending",
        "in_progress",
        "resolved",
        "reopened",
        "rejected",
      ],
      complaint_verification_status: [
        "unverified",
        "pending",
        "verified",
        "rejected",
      ],
      evidence_type: [
        "initial_report",
        "additional_evidence",
        "resolution_evidence",
      ],
    },
  },
} as const
