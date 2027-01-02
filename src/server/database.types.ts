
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
            "admin_actions": {
                  Row: {
                    "action": Database["public"]['Enums']["admin_action"],"admin_action_id": number,"admin_id": string,"ask_id": string | null,"changes": Json | null,"done_at": string,"note": string | null,"person_id": string | null,"reason": string | null,"report_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": Database["public"]['Enums']["admin_action"],"admin_action_id"?: never,"admin_id": string,"ask_id"?: string | null,"changes"?: Json | null,"done_at"?: string,"note"?: string | null,"person_id"?: string | null,"reason"?: string | null,"report_id"?: string | null
                  }
                  Update: {
                    "action"?: Database["public"]['Enums']["admin_action"],"admin_action_id"?: never,"admin_id"?: string,"ask_id"?: string | null,"changes"?: Json | null,"done_at"?: string,"note"?: string | null,"person_id"?: string | null,"reason"?: string | null,"report_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"admins": {
                  Row: {
                    "person_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "person_id": string
                  }
                  Update: {
                    "person_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"ask_meeting_points": {
                  Row: {
                    "ask_id": string,"meeting_point": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ask_id": string,"meeting_point": string
                  }
                  Update: {
                    "ask_id"?: string,"meeting_point"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ask_meeting_points_ask_id_fkey"
      columns: ["ask_id"]
isOneToOne: true
      referencedRelation: "asks"
      referencedColumns: ["ask_id"]
    }
                  ]
                },"asks": {
                  Row: {
                    "ask_id": string,"asker_id": string,"buddies_needed": number,"cancelled_at": string | null,"category": Database["public"]['Enums']["category"],"chat_opened_at": string | null,"closed_at": string | null,"details": string,"hidden_at": string | null,"kind": Database["public"]['Enums']["ask_kind"],"neighbourhood": string | null,"oldest_age": number | null,"online": boolean,"posted_at": string,"removed_at": string | null,"renewed_at": string | null,"same_gender": boolean,"shares_links": boolean,"starts_at": string | null,"title": string,"verified_only": boolean,"who_pays": Database["public"]['Enums']["who_pays"] | null,"youngest_age": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "ask_id"?: string,"asker_id": string,"buddies_needed": number,"cancelled_at"?: string | null,"category": Database["public"]['Enums']["category"],"chat_opened_at"?: string | null,"closed_at"?: string | null,"details"?: string,"hidden_at"?: string | null,"kind": Database["public"]['Enums']["ask_kind"],"neighbourhood"?: string | null,"oldest_age"?: number | null,"online": boolean,"posted_at"?: string,"removed_at"?: string | null,"renewed_at"?: string | null,"same_gender"?: boolean,"shares_links"?: boolean,"starts_at"?: string | null,"title": string,"verified_only"?: boolean,"who_pays"?: Database["public"]['Enums']["who_pays"] | null,"youngest_age"?: number | null
                  }
                  Update: {
                    "ask_id"?: string,"asker_id"?: string,"buddies_needed"?: number,"cancelled_at"?: string | null,"category"?: Database["public"]['Enums']["category"],"chat_opened_at"?: string | null,"closed_at"?: string | null,"details"?: string,"hidden_at"?: string | null,"kind"?: Database["public"]['Enums']["ask_kind"],"neighbourhood"?: string | null,"oldest_age"?: number | null,"online"?: boolean,"posted_at"?: string,"removed_at"?: string | null,"renewed_at"?: string | null,"same_gender"?: boolean,"shares_links"?: boolean,"starts_at"?: string | null,"title"?: string,"verified_only"?: boolean,"who_pays"?: Database["public"]['Enums']["who_pays"] | null,"youngest_age"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "asks_asker_id_fkey"
      columns: ["asker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["person_id"]
    },{
      foreignKeyName: "asks_neighbourhood_fkey"
      columns: ["neighbourhood"]
isOneToOne: false
      referencedRelation: "neighbourhoods"
      referencedColumns: ["name"]
    }
                  ]
                },"blocks": {
                  Row: {
                    "blocked_id": string,"blocker_id": string,"position": number
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_id": string,"blocker_id": string,"position"?: never
                  }
                  Update: {
                    "blocked_id"?: string,"blocker_id"?: string,"position"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "blocks_blocked_id_fkey"
      columns: ["blocked_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["person_id"]
    },{
      foreignKeyName: "blocks_blocker_id_fkey"
      columns: ["blocker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["person_id"]
    }
                  ]
                },"chat_messages": {
                  Row: {
                    "ask_id": string,"message_id": string,"position": number,"sender_id": string,"sent_at": string,"text": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ask_id": string,"message_id": string,"position"?: never,"sender_id": string,"sent_at"?: string,"text": string
                  }
                  Update: {
                    "ask_id"?: string,"message_id"?: string,"position"?: never,"sender_id"?: string,"sent_at"?: string,"text"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chat_messages_ask_id_fkey"
      columns: ["ask_id"]
isOneToOne: false
      referencedRelation: "asks"
      referencedColumns: ["ask_id"]
    },{
      foreignKeyName: "chat_messages_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["person_id"]
    }
                  ]
                },"chat_reads": {
                  Row: {
                    "ask_id": string,"person_id": string,"up_to": number
                  }
                  ComputedFields: never
                  Insert: {
                    "ask_id": string,"person_id": string,"up_to": number
                  }
                  Update: {
                    "ask_id"?: string,"person_id"?: string,"up_to"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "chat_reads_ask_id_fkey"
      columns: ["ask_id"]
isOneToOne: false
      referencedRelation: "asks"
      referencedColumns: ["ask_id"]
    },{
      foreignKeyName: "chat_reads_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["person_id"]
    }
                  ]
                },"identity_marks": {
                  Row: {
                    "mark": string,"person_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "mark": string,"person_id": string
                  }
                  Update: {
                    "mark"?: string,"person_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"join_requests": {
                  Row: {
                    "ask_id": string,"ended_at": string | null,"join_request_id": string,"message": string,"requester_id": string,"sent_at": string,"shares_links": boolean,"status": Database["public"]['Enums']["join_request_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "ask_id": string,"ended_at"?: string | null,"join_request_id"?: string,"message": string,"requester_id": string,"sent_at"?: string,"shares_links"?: boolean,"status"?: Database["public"]['Enums']["join_request_status"]
                  }
                  Update: {
                    "ask_id"?: string,"ended_at"?: string | null,"join_request_id"?: string,"message"?: string,"requester_id"?: string,"sent_at"?: string,"shares_links"?: boolean,"status"?: Database["public"]['Enums']["join_request_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "join_requests_ask_id_fkey"
      columns: ["ask_id"]
isOneToOne: false
      referencedRelation: "asks"
      referencedColumns: ["ask_id"]
    },{
      foreignKeyName: "join_requests_requester_id_fkey"
      columns: ["requester_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["person_id"]
    }
                  ]
                },"neighbourhoods": {
                  Row: {
                    "latitude": number,"longitude": number,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "latitude": number,"longitude": number,"name": string
                  }
                  Update: {
                    "latitude"?: number,"longitude"?: number,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"phone_codes": {
                  Row: {
                    "by_sms": boolean,"expires_at": string,"has_failed": boolean,"is_used": boolean,"person_id": string,"phone_code_id": number,"phone_number": string,"sent_at": string,"tries": number
                  }
                  ComputedFields: never
                  Insert: {
                    "by_sms": boolean,"expires_at": string,"has_failed"?: boolean,"is_used"?: boolean,"person_id": string,"phone_code_id"?: never,"phone_number": string,"sent_at"?: string,"tries"?: number
                  }
                  Update: {
                    "by_sms"?: boolean,"expires_at"?: string,"has_failed"?: boolean,"is_used"?: boolean,"person_id"?: string,"phone_code_id"?: never,"phone_number"?: string,"sent_at"?: string,"tries"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "phone_codes_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["person_id"]
    }
                  ]
                },"phone_numbers": {
                  Row: {
                    "confirmed_at": string,"person_id": string,"phone_number": string
                  }
                  ComputedFields: never
                  Insert: {
                    "confirmed_at"?: string,"person_id": string,"phone_number": string
                  }
                  Update: {
                    "confirmed_at"?: string,"person_id"?: string,"phone_number"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "phone_numbers_person_id_fkey"
      columns: ["person_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["person_id"]
    }
                  ]
                },"pictures_to_delete": {
                  Row: {
                    "delete_after": string,"picture_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "delete_after"?: string,"picture_id": string
                  }
                  Update: {
                    "delete_after"?: string,"picture_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "bio": string,"created_at": string,"date_of_birth": string,"facebook_link": string | null,"first_name": string,"gender": Database["public"]['Enums']["gender"],"instagram_link": string | null,"interests": (Database["public"]['Enums']["category"])[],"neighbourhood": string,"person_id": string,"picture_id": string | null,"safety_tips_read_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bio"?: string,"created_at"?: string,"date_of_birth": string,"facebook_link"?: string | null,"first_name": string,"gender": Database["public"]['Enums']["gender"],"instagram_link"?: string | null,"interests": (Database["public"]['Enums']["category"])[],"neighbourhood": string,"person_id": string,"picture_id"?: string | null,"safety_tips_read_at"?: string | null
                  }
                  Update: {
                    "bio"?: string,"created_at"?: string,"date_of_birth"?: string,"facebook_link"?: string | null,"first_name"?: string,"gender"?: Database["public"]['Enums']["gender"],"instagram_link"?: string | null,"interests"?: (Database["public"]['Enums']["category"])[],"neighbourhood"?: string,"person_id"?: string,"picture_id"?: string | null,"safety_tips_read_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_neighbourhood_fkey"
      columns: ["neighbourhood"]
isOneToOne: false
      referencedRelation: "neighbourhoods"
      referencedColumns: ["name"]
    }
                  ]
                },"reports": {
                  Row: {
                    "ask": Json | null,"ask_id": string | null,"author": NonNullable<Json>,"author_id": string,"details": string,"kind": Database["public"]['Enums']["report_kind"],"message_id": string | null,"messages": Json | null,"picture_id": string | null,"reason": Database["public"]['Enums']["report_reason"],"report_id": string,"reported_at": string,"reporter_id": string,"review_action_id": number | null,"shared_asks": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "ask"?: Json | null,"ask_id"?: string | null,"author": NonNullable<Json>,"author_id": string,"details": string,"kind": Database["public"]['Enums']["report_kind"],"message_id"?: string | null,"messages"?: Json | null,"picture_id"?: string | null,"reason": Database["public"]['Enums']["report_reason"],"report_id"?: string,"reported_at"?: string,"reporter_id": string,"review_action_id"?: number | null,"shared_asks"?: Json | null
                  }
                  Update: {
                    "ask"?: Json | null,"ask_id"?: string | null,"author"?: NonNullable<Json>,"author_id"?: string,"details"?: string,"kind"?: Database["public"]['Enums']["report_kind"],"message_id"?: string | null,"messages"?: Json | null,"picture_id"?: string | null,"reason"?: Database["public"]['Enums']["report_reason"],"report_id"?: string,"reported_at"?: string,"reporter_id"?: string,"review_action_id"?: number | null,"shared_asks"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_review_action_id_fkey"
      columns: ["review_action_id"]
isOneToOne: false
      referencedRelation: "admin_actions"
      referencedColumns: ["admin_action_id"]
    }
                  ]
                },"restrictions": {
                  Row: {
                    "admin_action_id": number,"ends_at": string | null,"lifted_at": string | null,"person_id": string,"restriction_id": number,"started_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "admin_action_id": number,"ends_at"?: string | null,"lifted_at"?: string | null,"person_id": string,"restriction_id"?: never,"started_at"?: string
                  }
                  Update: {
                    "admin_action_id"?: number,"ends_at"?: string | null,"lifted_at"?: string | null,"person_id"?: string,"restriction_id"?: never,"started_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "restrictions_admin_action_id_fkey"
      columns: ["admin_action_id"]
isOneToOne: false
      referencedRelation: "admin_actions"
      referencedColumns: ["admin_action_id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_join_request":
{ Args: { "join_request_id": string }; Returns: undefined
                           },
"admin_ban_person":
{ Args: { "note"?: string,"person_id": string,"reason": string,"report_id"?: string }; Returns: undefined
                           },
"admin_correct_details":
{ Args: { "date_of_birth"?: string,"gender"?: Database["public"]['Enums']["gender"],"note"?: string,"person_id": string,"reason": string,"report_id"?: string }; Returns: undefined
                           },
"admin_dismiss_report":
{ Args: { "reason"?: string,"report_id": string }; Returns: undefined
                           },
"admin_get_open_reports":
{ Args: Record<PropertyKey, never>; Returns: {
              "ask": Json,"ask_id": string,"ask_state": Database["public"]['Enums']["ask_visibility"],"author": Json,"author_id": string,"details": string,"edited_ask": Json,"is_overdue": boolean,"kind": Database["public"]['Enums']["report_kind"],"message_id": string,"messages": Json,"picture_id": string,"reason": Database["public"]['Enums']["report_reason"],"report_id": string,"reported_at": string,"reporter_first_name": string,"shared_asks": Json
            }[]
                           },
"admin_get_person":
{ Args: { "id_or_email": string }; Returns: {
              "actions": Json,"date_of_birth": string,"email": string,"ends_at": string,"first_name": string,"gender": Database["public"]['Enums']["gender"],"is_admin": boolean,"note": string,"person_id": string,"reason": string,"started_at": string,"state": Database["public"]['Enums']["access_state"]
            }[]
                           },
"admin_get_removed_asks":
{ Args: Record<PropertyKey, never>; Returns: {
              "ask": Json,"ask_id": string,"asker_id": string,"removed_at": string
            }[]
                           },
"admin_get_restricted_people":
{ Args: Record<PropertyKey, never>; Returns: {
              "email": string,"ends_at": string,"first_name": string,"note": string,"person_id": string,"reason": string,"started_at": string,"state": Database["public"]['Enums']["access_state"]
            }[]
                           },
"admin_lift_restriction":
{ Args: { "person_id": string,"reason": string }; Returns: undefined
                           },
"admin_remove_ask":
{ Args: { "ask_id": string,"reason"?: string }; Returns: undefined
                           },
"admin_restore_ask":
{ Args: { "ask_id": string,"reason"?: string }; Returns: undefined
                           },
"admin_suspend_person":
{ Args: { "days": number,"note"?: string,"person_id": string,"reason": string,"report_id"?: string }; Returns: undefined
                           },
"am_i_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"block_person":
{ Args: { "person_id": string }; Returns: undefined
                           },
"cancel_ask":
{ Args: { "ask_id": string }; Returns: undefined
                           },
"check_request":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"close_ask":
{ Args: { "ask_id": string }; Returns: undefined
                           },
"confirm_phone_number":
{ Args: { "person_id": string,"phone_number": string }; Returns: boolean
                           },
"create_my_profile":
{ Args: { "date_of_birth": string,"first_name": string,"gender": Database["public"]['Enums']["gender"],"interests": (Database["public"]['Enums']["category"])[],"neighbourhood": string }; Returns: undefined
                           },
"decline_join_request":
{ Args: { "join_request_id": string }; Returns: undefined
                           },
"dismiss_safety_tips":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"edit_ask":
{ Args: { "ask_id": string,"buddies_needed"?: number,"category": Database["public"]['Enums']["category"],"details"?: string,"kind": Database["public"]['Enums']["ask_kind"],"meeting_point"?: string,"neighbourhood"?: string,"oldest_age"?: number,"online": boolean,"same_gender"?: boolean,"shares_links"?: boolean,"starts_at"?: string,"title": string,"verified_only"?: boolean,"who_pays"?: Database["public"]['Enums']["who_pays"],"youngest_age"?: number }; Returns: undefined
                           },
"fail_phone_code":
{ Args: { "person_id": string }; Returns: undefined
                           },
"forget_deleted_pictures":
{ Args: { "picture_ids": (string)[] }; Returns: undefined
                           },
"get_ask":
{ Args: { "ask_id": string }; Returns: {
              "ask_id": string,"asker_age": number,"asker_first_name": string,"asker_id": string,"asker_is_verified": boolean,"asker_picture_id": string,"buddies_needed": number,"category": Database["public"]['Enums']["category"],"details": string,"distance_km": number,"has_blocked_buddy": boolean,"has_chat": boolean,"join_request_status": Database["public"]['Enums']["join_request_status"],"kind": Database["public"]['Enums']["ask_kind"],"neighbourhood": string,"oldest_age": number,"online": boolean,"same_gender": boolean,"shares_links": boolean,"spots_left": number,"starts_at": string,"status": Database["public"]['Enums']["ask_status"],"title": string,"verified_only": boolean,"who_pays": Database["public"]['Enums']["who_pays"],"youngest_age": number
            }[]
                           },
"get_blocked_people":
{ Args: Record<PropertyKey, never>; Returns: {
              "first_name": string,"is_verified": boolean,"person_id": string
            }[]
                           },
"get_chat":
{ Args: { "ask_id": string }; Returns: {
              "ask_id": string,"asker_first_name": string,"asker_id": string,"has_blocked_buddy": boolean,"is_read_only": boolean,"kind": Database["public"]['Enums']["ask_kind"],"online": boolean,"show_safety_tips": boolean,"status": Database["public"]['Enums']["ask_status"],"title": string
            }[]
                           },
"get_chat_messages":
{ Args: { "ask_id": string,"before"?: number,"page_size"?: number }; Returns: {
              "message_id": string,"position": number,"sender_first_name": string,"sender_id": string,"sender_is_verified": boolean,"sent_at": string,"text": string
            }[]
                           },
"get_chat_people":
{ Args: { "ask_id": string }; Returns: {
              "first_name": string,"is_verified": boolean,"person_id": string,"picture_id": string
            }[]
                           },
"get_feed":
{ Args: { "after"?: string,"dates"?: Database["public"]['Enums']["feed_dates"],"only_category"?: Database["public"]['Enums']["category"],"page_size"?: number,"within_km"?: number }; Returns: {
              "ask_id": string,"asker_first_name": string,"asker_is_verified": boolean,"asker_picture_id": string,"buddies_needed": number,"category": Database["public"]['Enums']["category"],"distance_km": number,"feed_position": string,"group_heading": string,"join_request_status": Database["public"]['Enums']["join_request_status"],"kind": Database["public"]['Enums']["ask_kind"],"neighbourhood": string,"online": boolean,"spots_left": number,"starts_at": string,"title": string,"verified_only": boolean
            }[]
                           },
"get_meeting_point":
{ Args: { "ask_id": string }; Returns: string
                           },
"get_my_access":
{ Args: Record<PropertyKey, never>; Returns: {
              "ends_at": string,"reason": string,"started_at": string,"state": Database["public"]['Enums']["access_state"]
            }[]
                           },
"get_my_account":
{ Args: Record<PropertyKey, never>; Returns: {
              "email": string,"server_time": string
            }[]
                           },
"get_my_asks":
{ Args: Record<PropertyKey, never>; Returns: {
              "ask_id": string,"buddies_needed": number,"category": Database["public"]['Enums']["category"],"expires_at": string,"has_chat": boolean,"is_sharing_links": boolean,"kind": Database["public"]['Enums']["ask_kind"],"neighbourhood": string,"online": boolean,"spots_left": number,"starts_at": string,"status": Database["public"]['Enums']["ask_status"],"title": string
            }[]
                           },
"get_my_chats":
{ Args: Record<PropertyKey, never>; Returns: {
              "ask_id": string,"category": Database["public"]['Enums']["category"],"is_unread": boolean,"latest_sender_first_name": string,"latest_sender_id": string,"latest_sender_is_verified": boolean,"latest_text": string,"title": string
            }[]
                           },
"get_my_join_requests":
{ Args: Record<PropertyKey, never>; Returns: {
              "ask_id": string,"ask_status": Database["public"]['Enums']["ask_status"],"asker_first_name": string,"asker_is_verified": boolean,"asker_picture_id": string,"buddies_needed": number,"category": Database["public"]['Enums']["category"],"distance_km": number,"has_blocked_buddy": boolean,"is_sharing_links": boolean,"join_request_id": string,"kind": Database["public"]['Enums']["ask_kind"],"message": string,"neighbourhood": string,"online": boolean,"spots_left": number,"starts_at": string,"status": Database["public"]['Enums']["join_request_status"],"title": string
            }[]
                           },
"get_my_profile":
{ Args: Record<PropertyKey, never>; Returns: {
              "age": number,"bio": string,"date_of_birth": string,"facebook_link": string,"first_name": string,"gender": Database["public"]['Enums']["gender"],"instagram_link": string,"interests": (Database["public"]['Enums']["category"])[],"neighbourhood": string,"phone_number": string,"picture_id": string
            }[]
                           },
"get_neighbourhoods":
{ Args: Record<PropertyKey, never>; Returns: {
              "latitude": number,"longitude": number,"name": string
            }[]
                           },
"get_pictures_to_delete":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"get_profile":
{ Args: { "person_id": string }; Returns: {
              "age": number,"bio": string,"can_open_picture": boolean,"facebook_link": string,"first_name": string,"gender": Database["public"]['Enums']["gender"],"instagram_link": string,"interests": (Database["public"]['Enums']["category"])[],"is_verified": boolean,"neighbourhood": string,"picture_id": string
            }[]
                           },
"get_requests_to_my_asks":
{ Args: Record<PropertyKey, never>; Returns: {
              "ask_id": string,"join_request_id": string,"message": string,"requester_age": number,"requester_first_name": string,"requester_id": string,"requester_is_verified": boolean,"requester_picture_id": string,"status": Database["public"]['Enums']["join_request_status"]
            }[]
                           },
"keep_my_phone":
{ Args: { "phone_token": string }; Returns: undefined
                           },
"leave_ask":
{ Args: { "ask_id": string }; Returns: undefined
                           },
"mark_chat_read":
{ Args: { "ask_id": string,"up_to": number }; Returns: undefined
                           },
"post_ask":
{ Args: { "buddies_needed"?: number,"category": Database["public"]['Enums']["category"],"details"?: string,"kind": Database["public"]['Enums']["ask_kind"],"meeting_point"?: string,"neighbourhood"?: string,"oldest_age"?: number,"online": boolean,"same_gender"?: boolean,"shares_links"?: boolean,"starts_at"?: string,"title": string,"verified_only"?: boolean,"who_pays"?: Database["public"]['Enums']["who_pays"],"youngest_age"?: number }; Returns: string
                           },
"remove_buddy":
{ Args: { "join_request_id": string }; Returns: undefined
                           },
"renew_ask":
{ Args: { "ask_id": string }; Returns: undefined
                           },
"report_ask":
{ Args: { "ask_id": string,"details"?: string,"reason": Database["public"]['Enums']["report_reason"] }; Returns: undefined
                           },
"report_message":
{ Args: { "details"?: string,"message_id": string,"reason": Database["public"]['Enums']["report_reason"] }; Returns: undefined
                           },
"report_profile":
{ Args: { "details"?: string,"person_id": string,"reason": Database["public"]['Enums']["report_reason"] }; Returns: undefined
                           },
"require_access":
{ Args: { "person_id": string }; Returns: undefined
                           },
"send_join_request":
{ Args: { "ask_id": string,"message": string,"shares_links"?: boolean }; Returns: string
                           },
"send_message":
{ Args: { "ask_id": string,"message_id": string,"text": string }; Returns: undefined
                           },
"set_picture":
{ Args: { "person_id": string,"picture_id"?: string }; Returns: undefined
                           },
"stand_in_allow_word":
{ Args: { "word": string }; Returns: undefined
                           },
"stand_in_ban_word":
{ Args: { "word": string }; Returns: undefined
                           },
"stand_in_connect":
{ Args: { "person_id": string,"provider": string,"provider_id": string }; Returns: undefined
                           },
"stand_in_forget_reports":
{ Args: { "person_id": string }; Returns: undefined
                           },
"stand_in_make_admin":
{ Args: { "person_id": string }; Returns: undefined
                           },
"stand_in_push_service_says":
{ Args: { "about": string,"error"?: string,"phone_token": string,"status"?: number }; Returns: undefined
                           },
"stand_in_send_notifications":
{ Args: { "person_ids": (string)[] }; Returns: undefined
                           },
"stand_in_sent_pushes":
{ Args: { "phone_token": string }; Returns: {
              "body": string,"data": Json,"title": string,"ttl": number
            }[]
                           },
"stand_in_set_clock":
{ Args: { "moment"?: string }; Returns: undefined
                           },
"start_phone_code":
{ Args: { "by_sms": boolean,"person_id": string,"typed_number": string }; Returns: Json
                           },
"start_picture":
{ Args: { "person_id": string }; Returns: string
                           },
"stop_sharing_links_with_asker":
{ Args: { "join_request_id": string }; Returns: undefined
                           },
"stop_sharing_links_with_buddies":
{ Args: { "ask_id": string }; Returns: undefined
                           },
"try_phone_code":
{ Args: { "person_id": string }; Returns: Json
                           },
"unblock_person":
{ Args: { "person_id": string }; Returns: undefined
                           },
"update_my_profile":
{ Args: { "bio": string,"facebook_link"?: string,"first_name": string,"instagram_link"?: string,"interests": (Database["public"]['Enums']["category"])[],"neighbourhood": string }; Returns: undefined
                           },
"withdraw_join_request":
{ Args: { "join_request_id": string }; Returns: undefined
                           }
          }
          Enums: {
            "access_state": "Allowed"|"Suspended"|"Banned","admin_action": "Dismiss report"|"Remove Ask"|"Restore Ask"|"Suspend person"|"Ban person"|"Lift suspension"|"Lift ban"|"Correct details","ask_kind": "One-off"|"Ongoing","ask_status": "Active"|"Closed"|"Past"|"Expired"|"Cancelled"|"Removed"|"Hidden","ask_visibility": "Visible"|"Hidden"|"Removed","category": "Study"|"Sports"|"Esports"|"Trips"|"Events & Screenings"|"Shopping"|"Business","feed_dates": "Today"|"Next 7 days"|"Ongoing","gender": "Woman"|"Man"|"Other","join_request_status": "Waiting"|"Accepted"|"Declined"|"Removed"|"Left"|"Withdrawn","report_kind": "Profile"|"Ask"|"Message","report_reason": "Romantic advances"|"Harassment or threats"|"Fake picture"|"False age or gender"|"No-show"|"Offensive content"|"Spam or scam"|"Something else","who_pays": "Each pays their own"|"Split"|"Free"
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
            "access_state": ["Allowed", "Suspended", "Banned"],"admin_action": ["Dismiss report", "Remove Ask", "Restore Ask", "Suspend person", "Ban person", "Lift suspension", "Lift ban", "Correct details"],"ask_kind": ["One-off", "Ongoing"],"ask_status": ["Active", "Closed", "Past", "Expired", "Cancelled", "Removed", "Hidden"],"ask_visibility": ["Visible", "Hidden", "Removed"],"category": ["Study", "Sports", "Esports", "Trips", "Events & Screenings", "Shopping", "Business"],"feed_dates": ["Today", "Next 7 days", "Ongoing"],"gender": ["Woman", "Man", "Other"],"join_request_status": ["Waiting", "Accepted", "Declined", "Removed", "Left", "Withdrawn"],"report_kind": ["Profile", "Ask", "Message"],"report_reason": ["Romantic advances", "Harassment or threats", "Fake picture", "False age or gender", "No-show", "Offensive content", "Spam or scam", "Something else"],"who_pays": ["Each pays their own", "Split", "Free"]
          }
        }
} as const
