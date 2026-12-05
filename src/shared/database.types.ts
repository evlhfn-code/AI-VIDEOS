
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "api_usage": {
                  Row: {
                    "cost_source": Database["public"]['Enums']["cost_source"],"cost_usd_micros": number | null,"created_at": string,"credits": number | null,"episode_id": string | null,"error": string | null,"id": string,"is_mock": boolean,"job_id": string | null,"model": string,"operation": string,"owner_id": string,"project_id": string | null,"provider": string,"request_count": number,"succeeded": boolean,"units": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_source"?: Database["public"]['Enums']["cost_source"],"cost_usd_micros"?: number | null,"created_at"?: string,"credits"?: number | null,"episode_id"?: string | null,"error"?: string | null,"id"?: string,"is_mock"?: boolean,"job_id"?: string | null,"model": string,"operation": string,"owner_id": string,"project_id"?: string | null,"provider": string,"request_count"?: number,"succeeded"?: boolean,"units"?: NonNullable<Json>
                  }
                  Update: {
                    "cost_source"?: Database["public"]['Enums']["cost_source"],"cost_usd_micros"?: number | null,"created_at"?: string,"credits"?: number | null,"episode_id"?: string | null,"error"?: string | null,"id"?: string,"is_mock"?: boolean,"job_id"?: string | null,"model"?: string,"operation"?: string,"owner_id"?: string,"project_id"?: string | null,"provider"?: string,"request_count"?: number,"succeeded"?: boolean,"units"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "api_usage_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episode_progress"
      referencedColumns: ["episode_id"]
    },{
      foreignKeyName: "api_usage_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "api_usage_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "api_usage_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"assets": {
                  Row: {
                    "checksum_sha256": string | null,"created_at": string,"duration_ms": number | null,"episode_id": string | null,"height": number | null,"id": string,"job_id": string | null,"kind": Database["public"]['Enums']["asset_kind"],"metadata": NonNullable<Json>,"mime_type": string,"model": string | null,"owner_id": string,"project_id": string | null,"prompt": string | null,"provider": string | null,"role": Database["public"]['Enums']["asset_role"],"size_bytes": number,"source": Database["public"]['Enums']["asset_source"],"status": Database["public"]['Enums']["asset_status"],"storage_bucket": string,"storage_path": string,"tags": (string)[],"title": string,"updated_at": string,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "checksum_sha256"?: string | null,"created_at"?: string,"duration_ms"?: number | null,"episode_id"?: string | null,"height"?: number | null,"id"?: string,"job_id"?: string | null,"kind": Database["public"]['Enums']["asset_kind"],"metadata"?: NonNullable<Json>,"mime_type": string,"model"?: string | null,"owner_id"?: string,"project_id"?: string | null,"prompt"?: string | null,"provider"?: string | null,"role"?: Database["public"]['Enums']["asset_role"],"size_bytes": number,"source"?: Database["public"]['Enums']["asset_source"],"status"?: Database["public"]['Enums']["asset_status"],"storage_bucket"?: string,"storage_path": string,"tags"?: (string)[],"title": string,"updated_at"?: string,"width"?: number | null
                  }
                  Update: {
                    "checksum_sha256"?: string | null,"created_at"?: string,"duration_ms"?: number | null,"episode_id"?: string | null,"height"?: number | null,"id"?: string,"job_id"?: string | null,"kind"?: Database["public"]['Enums']["asset_kind"],"metadata"?: NonNullable<Json>,"mime_type"?: string,"model"?: string | null,"owner_id"?: string,"project_id"?: string | null,"prompt"?: string | null,"provider"?: string | null,"role"?: Database["public"]['Enums']["asset_role"],"size_bytes"?: number,"source"?: Database["public"]['Enums']["asset_source"],"status"?: Database["public"]['Enums']["asset_status"],"storage_bucket"?: string,"storage_path"?: string,"tags"?: (string)[],"title"?: string,"updated_at"?: string,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "assets_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episode_progress"
      referencedColumns: ["episode_id"]
    },{
      foreignKeyName: "assets_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assets_job_fk"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assets_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"episodes": {
                  Row: {
                    "created_at": string,"current_stage": Database["public"]['Enums']["pipeline_stage_key"] | null,"id": string,"number": number,"owner_id": string,"project_id": string,"status": Database["public"]['Enums']["episode_status"],"synopsis": string | null,"target_duration_s": number,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"current_stage"?: Database["public"]['Enums']["pipeline_stage_key"] | null,"id"?: string,"number": number,"owner_id"?: string,"project_id": string,"status"?: Database["public"]['Enums']["episode_status"],"synopsis"?: string | null,"target_duration_s"?: number,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"current_stage"?: Database["public"]['Enums']["pipeline_stage_key"] | null,"id"?: string,"number"?: number,"owner_id"?: string,"project_id"?: string,"status"?: Database["public"]['Enums']["episode_status"],"synopsis"?: string | null,"target_duration_s"?: number,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "episodes_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"jobs": {
                  Row: {
                    "attempts": number,"completed_at": string | null,"created_at": string,"episode_id": string | null,"id": string,"idempotency_key": string | null,"last_error": string | null,"lease_expires_at": string | null,"locked_at": string | null,"locked_by": string | null,"max_attempts": number,"owner_id": string,"payload": NonNullable<Json>,"priority": number,"progress": number,"progress_message": string | null,"project_id": string | null,"result": Json | null,"run_at": string,"stage_id": string | null,"status": Database["public"]['Enums']["job_status"],"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"completed_at"?: string | null,"created_at"?: string,"episode_id"?: string | null,"id"?: string,"idempotency_key"?: string | null,"last_error"?: string | null,"lease_expires_at"?: string | null,"locked_at"?: string | null,"locked_by"?: string | null,"max_attempts"?: number,"owner_id": string,"payload"?: NonNullable<Json>,"priority"?: number,"progress"?: number,"progress_message"?: string | null,"project_id"?: string | null,"result"?: Json | null,"run_at"?: string,"stage_id"?: string | null,"status"?: Database["public"]['Enums']["job_status"],"type": string,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"completed_at"?: string | null,"created_at"?: string,"episode_id"?: string | null,"id"?: string,"idempotency_key"?: string | null,"last_error"?: string | null,"lease_expires_at"?: string | null,"locked_at"?: string | null,"locked_by"?: string | null,"max_attempts"?: number,"owner_id"?: string,"payload"?: NonNullable<Json>,"priority"?: number,"progress"?: number,"progress_message"?: string | null,"project_id"?: string | null,"result"?: Json | null,"run_at"?: string,"stage_id"?: string | null,"status"?: Database["public"]['Enums']["job_status"],"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "jobs_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episode_progress"
      referencedColumns: ["episode_id"]
    },{
      foreignKeyName: "jobs_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "jobs_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "jobs_stage_id_fkey"
      columns: ["stage_id"]
isOneToOne: false
      referencedRelation: "pipeline_stages"
      referencedColumns: ["id"]
    }
                  ]
                },"pipeline_stages": {
                  Row: {
                    "attempts": number,"completed_at": string | null,"created_at": string,"episode_id": string,"error": string | null,"id": string,"output": NonNullable<Json>,"owner_id": string,"position": number,"requires_approval": boolean,"stage": Database["public"]['Enums']["pipeline_stage_key"],"started_at": string | null,"status": Database["public"]['Enums']["stage_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"completed_at"?: string | null,"created_at"?: string,"episode_id": string,"error"?: string | null,"id"?: string,"output"?: NonNullable<Json>,"owner_id": string,"position": number,"requires_approval"?: boolean,"stage": Database["public"]['Enums']["pipeline_stage_key"],"started_at"?: string | null,"status"?: Database["public"]['Enums']["stage_status"],"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"completed_at"?: string | null,"created_at"?: string,"episode_id"?: string,"error"?: string | null,"id"?: string,"output"?: NonNullable<Json>,"owner_id"?: string,"position"?: number,"requires_approval"?: boolean,"stage"?: Database["public"]['Enums']["pipeline_stage_key"],"started_at"?: string | null,"status"?: Database["public"]['Enums']["stage_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pipeline_stages_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episode_progress"
      referencedColumns: ["episode_id"]
    },{
      foreignKeyName: "pipeline_stages_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"default_budget_usd_micros": number | null,"display_name": string | null,"id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"default_budget_usd_micros"?: number | null,"display_name"?: string | null,"id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"default_budget_usd_micros"?: number | null,"display_name"?: string | null,"id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"projects": {
                  Row: {
                    "budget_usd_micros": number | null,"concept": string,"cover_asset_id": string | null,"created_at": string,"genre": Database["public"]['Enums']["genre"],"id": string,"logline": string | null,"owner_id": string,"status": Database["public"]['Enums']["project_status"],"target_duration_s": number,"title": string,"tone": string | null,"universe_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "budget_usd_micros"?: number | null,"concept"?: string,"cover_asset_id"?: string | null,"created_at"?: string,"genre"?: Database["public"]['Enums']["genre"],"id"?: string,"logline"?: string | null,"owner_id"?: string,"status"?: Database["public"]['Enums']["project_status"],"target_duration_s"?: number,"title": string,"tone"?: string | null,"universe_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "budget_usd_micros"?: number | null,"concept"?: string,"cover_asset_id"?: string | null,"created_at"?: string,"genre"?: Database["public"]['Enums']["genre"],"id"?: string,"logline"?: string | null,"owner_id"?: string,"status"?: Database["public"]['Enums']["project_status"],"target_duration_s"?: number,"title"?: string,"tone"?: string | null,"universe_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "projects_cover_asset_fk"
      columns: ["cover_asset_id"]
isOneToOne: false
      referencedRelation: "assets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "projects_universe_id_fkey"
      columns: ["universe_id"]
isOneToOne: false
      referencedRelation: "universes"
      referencedColumns: ["id"]
    }
                  ]
                },"provider_pricing": {
                  Row: {
                    "created_at": string,"effective_from": string,"id": string,"is_estimate": boolean,"model": string,"notes": string | null,"operation": string,"provider": string,"source_url": string | null,"unit": string,"usd_micros_per_unit": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"effective_from"?: string,"id"?: string,"is_estimate"?: boolean,"model": string,"notes"?: string | null,"operation": string,"provider": string,"source_url"?: string | null,"unit": string,"usd_micros_per_unit": number
                  }
                  Update: {
                    "created_at"?: string,"effective_from"?: string,"id"?: string,"is_estimate"?: boolean,"model"?: string,"notes"?: string | null,"operation"?: string,"provider"?: string,"source_url"?: string | null,"unit"?: string,"usd_micros_per_unit"?: number
                  }
                  Relationships: [
                    
                  ]
                },"universes": {
                  Row: {
                    "created_at": string,"description": string | null,"genre": Database["public"]['Enums']["genre"] | null,"id": string,"logline": string | null,"name": string,"owner_id": string,"tone": string | null,"updated_at": string,"visual_style": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"genre"?: Database["public"]['Enums']["genre"] | null,"id"?: string,"logline"?: string | null,"name": string,"owner_id"?: string,"tone"?: string | null,"updated_at"?: string,"visual_style"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"genre"?: Database["public"]['Enums']["genre"] | null,"id"?: string,"logline"?: string | null,"name"?: string,"owner_id"?: string,"tone"?: string | null,"updated_at"?: string,"visual_style"?: string | null
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "episode_progress": {
                  Row: {
                    "awaiting_approval_stages": number | null,"completed_stages": number | null,"episode_id": string,"failed_stages": number | null,"next_stage": Database["public"]['Enums']["pipeline_stage_key"] | null,"owner_id": string,"project_id": string,"total_stages": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "episodes_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"status_counts": {
                  Row: {
                    "count": number | null,"entity": string | null,"status": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"usage_daily": {
                  Row: {
                    "day": string | null,"estimated_cost_usd_micros": number | null,"failed_requests": number | null,"known_cost_usd_micros": number | null,"mock_requests": number | null,"owner_id": string,"provider": string,"requests": number | null,"unknown_cost_requests": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"usage_daily_by_project": {
                  Row: {
                    "day": string | null,"estimated_cost_usd_micros": number | null,"failed_requests": number | null,"known_cost_usd_micros": number | null,"mock_requests": number | null,"owner_id": string,"project_id": string | null,"provider": string,"requests": number | null,"unknown_cost_requests": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "api_usage_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"workspace_stats": {
                  Row: {
                    "active_job_count": number | null,"active_project_count": number | null,"asset_count": number | null,"episode_count": number | null,"failed_job_count": number | null,"project_count": number | null,"storage_bytes": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "cancel_job":
{ Args: { "p_job_id": string,"p_owner_id": string }; Returns: {
              "attempts": number,
"completed_at": string | null,
"created_at": string,
"episode_id": string | null,
"id": string,
"idempotency_key": string | null,
"last_error": string | null,
"lease_expires_at": string | null,
"locked_at": string | null,
"locked_by": string | null,
"max_attempts": number,
"owner_id": string,
"payload": NonNullable<Json>,
"priority": number,
"progress": number,
"progress_message": string | null,
"project_id": string | null,
"result": Json | null,
"run_at": string,
"stage_id": string | null,
"status": Database["public"]['Enums']["job_status"],
"type": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "jobs"
        isOneToOne: true
        isSetofReturn: false
      } },
"claim_jobs":
{ Args: { "p_lease_seconds"?: number,"p_limit"?: number,"p_types": (string)[],"p_worker": string }; Returns: {
              "attempts": number,
"completed_at": string | null,
"created_at": string,
"episode_id": string | null,
"id": string,
"idempotency_key": string | null,
"last_error": string | null,
"lease_expires_at": string | null,
"locked_at": string | null,
"locked_by": string | null,
"max_attempts": number,
"owner_id": string,
"payload": NonNullable<Json>,
"priority": number,
"progress": number,
"progress_message": string | null,
"project_id": string | null,
"result": Json | null,
"run_at": string,
"stage_id": string | null,
"status": Database["public"]['Enums']["job_status"],
"type": string,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "jobs"
        isOneToOne: false
        isSetofReturn: true
      } },
"complete_job":
{ Args: { "p_attempt": number,"p_job_id": string,"p_result"?: Json,"p_worker": string }; Returns: boolean
                           },
"enqueue_job":
{ Args: { "p_episode_id"?: string,"p_idempotency_key"?: string,"p_max_attempts"?: number,"p_owner_id": string,"p_payload"?: Json,"p_priority"?: number,"p_project_id"?: string,"p_run_at"?: string,"p_stage_id"?: string,"p_type": string }; Returns: {
              "attempts": number,
"completed_at": string | null,
"created_at": string,
"episode_id": string | null,
"id": string,
"idempotency_key": string | null,
"last_error": string | null,
"lease_expires_at": string | null,
"locked_at": string | null,
"locked_by": string | null,
"max_attempts": number,
"owner_id": string,
"payload": NonNullable<Json>,
"priority": number,
"progress": number,
"progress_message": string | null,
"project_id": string | null,
"result": Json | null,
"run_at": string,
"stage_id": string | null,
"status": Database["public"]['Enums']["job_status"],
"type": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "jobs"
        isOneToOne: true
        isSetofReturn: false
      } },
"fail_job":
{ Args: { "p_attempt": number,"p_error": string,"p_job_id": string,"p_retryable"?: boolean,"p_worker": string }; Returns: Database["public"]['Enums']["job_status"]
                           },
"heartbeat_job":
{ Args: { "p_attempt": number,"p_job_id": string,"p_lease_seconds"?: number,"p_message"?: string,"p_progress"?: number,"p_worker": string }; Returns: boolean
                           },
"job_backoff":
{ Args: { "p_attempts": number }; Returns: string
                           },
"requeue_stale_jobs":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"retry_job":
{ Args: { "p_job_id": string,"p_owner_id": string }; Returns: {
              "attempts": number,
"completed_at": string | null,
"created_at": string,
"episode_id": string | null,
"id": string,
"idempotency_key": string | null,
"last_error": string | null,
"lease_expires_at": string | null,
"locked_at": string | null,
"locked_by": string | null,
"max_attempts": number,
"owner_id": string,
"payload": NonNullable<Json>,
"priority": number,
"progress": number,
"progress_message": string | null,
"project_id": string | null,
"result": Json | null,
"run_at": string,
"stage_id": string | null,
"status": Database["public"]['Enums']["job_status"],
"type": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "jobs"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            "asset_kind": "image"|"video"|"audio"|"document"|"other","asset_role": "upload"|"character_reference"|"environment_reference"|"scene_image"|"scene_clip"|"narration"|"dialogue"|"sfx"|"music"|"ambience"|"subtitles"|"final_render"|"thumbnail"|"other","asset_source": "upload"|"generated"|"render","asset_status": "pending"|"ready"|"approved"|"rejected"|"archived"|"failed","cost_source": "provider_reported"|"price_table_estimate"|"unknown"|"mock","episode_status": "draft"|"in_production"|"awaiting_approval"|"completed"|"failed"|"archived","genre": "overpowered_protagonist"|"fantasy"|"dark_fantasy"|"supernatural"|"revenge"|"reincarnation"|"psychological_horror"|"mystery"|"science_fiction"|"action"|"comedy","job_status": "queued"|"processing"|"completed"|"failed"|"cancelled","pipeline_stage_key": "concept"|"story_development"|"script_generation"|"script_approval"|"character_generation"|"character_approval"|"storyboarding"|"storyboard_approval"|"image_generation"|"image_approval"|"video_generation"|"voice_generation"|"sound_design"|"video_assembly"|"quality_control"|"final_render"|"export","project_status": "active"|"archived","stage_status": "pending"|"queued"|"processing"|"awaiting_approval"|"completed"|"failed"|"cancelled"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "asset_kind": ["image", "video", "audio", "document", "other"],"asset_role": ["upload", "character_reference", "environment_reference", "scene_image", "scene_clip", "narration", "dialogue", "sfx", "music", "ambience", "subtitles", "final_render", "thumbnail", "other"],"asset_source": ["upload", "generated", "render"],"asset_status": ["pending", "ready", "approved", "rejected", "archived", "failed"],"cost_source": ["provider_reported", "price_table_estimate", "unknown", "mock"],"episode_status": ["draft", "in_production", "awaiting_approval", "completed", "failed", "archived"],"genre": ["overpowered_protagonist", "fantasy", "dark_fantasy", "supernatural", "revenge", "reincarnation", "psychological_horror", "mystery", "science_fiction", "action", "comedy"],"job_status": ["queued", "processing", "completed", "failed", "cancelled"],"pipeline_stage_key": ["concept", "story_development", "script_generation", "script_approval", "character_generation", "character_approval", "storyboarding", "storyboard_approval", "image_generation", "image_approval", "video_generation", "voice_generation", "sound_design", "video_assembly", "quality_control", "final_render", "export"],"project_status": ["active", "archived"],"stage_status": ["pending", "queued", "processing", "awaiting_approval", "completed", "failed", "cancelled"]
          }
        }
} as const
