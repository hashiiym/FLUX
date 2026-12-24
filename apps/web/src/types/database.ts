export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type ProjectStatus = "active" | "archived";
export type ProjectRole = "owner" | "editor" | "viewer";

export type HardwareType = "esp32" | "esp32_s3" | "esp32_c3" | "virtual_simulator";
export type ProvisioningStatus = "pending" | "provisioned" | "revoked";
export type DeviceLastStatus = "unknown" | "online" | "offline";
export type DatastreamDataType = "integer" | "float" | "boolean" | "string";
export type DatastreamDirection = "telemetry" | "command" | "reported_state";
export type UsageScopeType = "global" | "project" | "device";
export type CommandStatus =
  | "queued"
  | "published"
  | "acknowledged"
  | "failed"
  | "rejected"
  | "timed_out";
export type WidgetType =
  | "value"
  | "gauge"
  | "line_chart"
  | "switch"
  | "button"
  | "slider"
  | "status"
  | "text"
  | "terminal"
  | "rgb_control"
  | "joystick"
  | "numeric_input"
  | "vertical_slider"
  | "dropdown"
  | "segmented"
  | "momentary"
  | "led_indicator"
  | "progress_bar"
  | "multi_chart"
  | "event_list"
  | "data_table";
export type EventType = "telemetry" | "status" | "command" | "ack" | "log" | "system";
export type EventSeverity = "info" | "warn" | "error";
export type AutomationRuleType = "telemetry_threshold" | "device_offline";
export type AutomationOperator = "gt" | "gte" | "lt" | "lte" | "eq";
export type AlertSeverity = "info" | "warn" | "critical";

export type OnboardingLifecycleStatus = "not_started" | "in_progress" | "skipped" | "completed";
export type CloudBuildStatus =
  | "queued"
  | "compiling"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "quota_blocked";
export type HardwareComponentType =
  | "relay"
  | "led"
  | "pwm_dimmer"
  | "rgb_led"
  | "dht11"
  | "dht22"
  | "ultrasonic"
  | "button_input"
  | "analog_sensor";
export type HardwareInitialState = "off" | "on" | "restore_safe";
export type HardwareFailsafeMode = "safe_off" | "hold_last" | "low";

export interface SketchFileEntry {
  name: string;
  content: string;
}

export interface UserOnboardingState {
  status: OnboardingLifecycleStatus;
  step: number;
  tourStep: number;
  tourCompleted: boolean;
  projectId: string | null;
  deviceId: string | null;
  dismissedAt: string | null;
  completedAt: string | null;
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string;
          avatar_url: string | null;
          onboarding_state: UserOnboardingState;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name?: string;
          avatar_url?: string | null;
          onboarding_state?: UserOnboardingState;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          display_name?: string;
          avatar_url?: string | null;
          onboarding_state?: UserOnboardingState;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      projects: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          description: string;
          status: ProjectStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          name: string;
          description?: string;
          status?: ProjectStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          name?: string;
          description?: string;
          status?: ProjectStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      project_members: {
        Row: {
          project_id: string;
          user_id: string;
          role: ProjectRole;
          created_at: string;
        };
        Insert: {
          project_id: string;
          user_id: string;
          role: ProjectRole;
          created_at?: string;
        };
        Update: {
          project_id?: string;
          user_id?: string;
          role?: ProjectRole;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_members_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ];
      };
      devices: {
        Row: {
          id: string;
          project_id: string;
          name: string;
          hardware_type: HardwareType;
          mqtt_username: string;
          credential_version: number;
          credential_hint: string;
          provisioning_status: ProvisioningStatus;
          is_archived: boolean;
          firmware_version: string;
          telemetry_interval_seconds: number;
          heartbeat_timeout_seconds: number;
          last_seen_at: string | null;
          last_status: DeviceLastStatus;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          name: string;
          hardware_type: HardwareType;
          mqtt_username: string;
          credential_version?: number;
          credential_hint?: string;
          provisioning_status?: ProvisioningStatus;
          is_archived?: boolean;
          firmware_version?: string;
          telemetry_interval_seconds?: number;
          heartbeat_timeout_seconds?: number;
          last_seen_at?: string | null;
          last_status?: DeviceLastStatus;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          name?: string;
          hardware_type?: HardwareType;
          mqtt_username?: string;
          credential_version?: number;
          credential_hint?: string;
          provisioning_status?: ProvisioningStatus;
          is_archived?: boolean;
          firmware_version?: string;
          telemetry_interval_seconds?: number;
          heartbeat_timeout_seconds?: number;
          last_seen_at?: string | null;
          last_status?: DeviceLastStatus;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "devices_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ];
      };
      datastreams: {
        Row: {
          id: string;
          device_id: string;
          channel_key: string;
          name: string;
          data_type: DatastreamDataType;
          direction: DatastreamDirection;
          unit: string;
          min_value: number | null;
          max_value: number | null;
          default_value: Json | null;
          enabled: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          device_id: string;
          channel_key: string;
          name: string;
          data_type: DatastreamDataType;
          direction: DatastreamDirection;
          unit?: string;
          min_value?: number | null;
          max_value?: number | null;
          default_value?: Json | null;
          enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          device_id?: string;
          channel_key?: string;
          name?: string;
          data_type?: DatastreamDataType;
          direction?: DatastreamDirection;
          unit?: string;
          min_value?: number | null;
          max_value?: number | null;
          default_value?: Json | null;
          enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "datastreams_device_id_fkey";
            columns: ["device_id"];
            isOneToOne: false;
            referencedRelation: "devices";
            referencedColumns: ["id"];
          },
        ];
      };
      telemetry: {
        Row: {
          id: number;
          device_id: string;
          message_id: string;
          schema_version: number;
          recorded_at: string;
          received_at: string;
          values: Json;
        };
        Insert: {
          id?: never;
          device_id: string;
          message_id: string;
          schema_version?: number;
          recorded_at: string;
          received_at?: string;
          values: Json;
        };
        Update: {
          id?: never;
          device_id?: string;
          message_id?: string;
          schema_version?: number;
          recorded_at?: string;
          received_at?: string;
          values?: Json;
        };
        Relationships: [];
      };
      device_state: {
        Row: {
          device_id: string;
          datastream_id: string;
          value: Json;
          recorded_at: string;
          received_at: string;
          updated_at: string;
        };
        Insert: {
          device_id: string;
          datastream_id: string;
          value: Json;
          recorded_at: string;
          received_at?: string;
          updated_at?: string;
        };
        Update: {
          device_id?: string;
          datastream_id?: string;
          value?: Json;
          recorded_at?: string;
          received_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      usage_daily: {
        Row: {
          usage_date: string;
          scope_type: UsageScopeType;
          scope_id: string;
          telemetry_batches: number;
          status_events: number;
          command_events: number;
          ack_events: number;
          rejected_events: number;
          payload_bytes: number;
          updated_at: string;
        };
        Insert: {
          usage_date?: string;
          scope_type: UsageScopeType;
          scope_id: string;
          telemetry_batches?: number;
          status_events?: number;
          command_events?: number;
          ack_events?: number;
          rejected_events?: number;
          payload_bytes?: number;
          updated_at?: string;
        };
        Update: {
          usage_date?: string;
          scope_type?: UsageScopeType;
          scope_id?: string;
          telemetry_batches?: number;
          status_events?: number;
          command_events?: number;
          ack_events?: number;
          rejected_events?: number;
          payload_bytes?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      dashboards: {
        Row: {
          id: string;
          project_id: string;
          name: string;
          description: string;
          layout_version: number;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          name: string;
          description?: string;
          layout_version?: number;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          name?: string;
          description?: string;
          layout_version?: number;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      commands: {
        Row: {
          id: string;
          project_id: string;
          device_id: string;
          datastream_id: string;
          requested_by: string;
          idempotency_key: string | null;
          channel_key: string;
          requested_value: Json;
          reported_value: Json | null;
          status: CommandStatus;
          ttl_seconds: number;
          issued_at: string;
          expires_at: string;
          published_at: string | null;
          acknowledged_at: string | null;
          ack_message: string;
          error_code: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          device_id: string;
          datastream_id: string;
          requested_by: string;
          idempotency_key?: string | null;
          channel_key: string;
          requested_value: Json;
          reported_value?: Json | null;
          status?: CommandStatus;
          ttl_seconds?: number;
          issued_at?: string;
          expires_at: string;
          published_at?: string | null;
          acknowledged_at?: string | null;
          ack_message?: string;
          error_code?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          device_id?: string;
          datastream_id?: string;
          requested_by?: string;
          idempotency_key?: string | null;
          channel_key?: string;
          requested_value?: Json;
          reported_value?: Json | null;
          status?: CommandStatus;
          ttl_seconds?: number;
          issued_at?: string;
          expires_at?: string;
          published_at?: string | null;
          acknowledged_at?: string | null;
          ack_message?: string;
          error_code?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      widgets: {
        Row: {
          id: string;
          dashboard_id: string;
          widget_type: WidgetType;
          title: string;
          bindings: Json;
          config: Json;
          layout: Json;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          dashboard_id: string;
          widget_type: WidgetType;
          title: string;
          bindings?: Json;
          config?: Json;
          layout?: Json;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          dashboard_id?: string;
          widget_type?: WidgetType;
          title?: string;
          bindings?: Json;
          config?: Json;
          layout?: Json;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      events: {
        Row: {
          id: number;
          project_id: string;
          device_id: string | null;
          event_type: EventType;
          severity: EventSeverity;
          summary: string;
          payload: Json;
          created_at: string;
        };
        Insert: {
          id?: never;
          project_id: string;
          device_id?: string | null;
          event_type: EventType;
          severity?: EventSeverity;
          summary: string;
          payload?: Json;
          created_at?: string;
        };
        Update: {
          id?: never;
          project_id?: string;
          device_id?: string | null;
          event_type?: EventType;
          severity?: EventSeverity;
          summary?: string;
          payload?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
      automation_rules: {
        Row: {
          id: string;
          project_id: string;
          device_id: string;
          name: string;
          rule_type: AutomationRuleType;
          channel_key: string | null;
          operator: AutomationOperator | null;
          threshold_value: number | null;
          hysteresis: number;
          is_active_condition: boolean;
          action_type: "alert_only" | "device_command";
          action_device_id: string | null;
          action_datastream_id: string | null;
          action_value: Json | null;
          severity: AlertSeverity;
          cooldown_seconds: number;
          is_enabled: boolean;
          last_triggered_at: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          device_id: string;
          name: string;
          rule_type: AutomationRuleType;
          channel_key?: string | null;
          operator?: AutomationOperator | null;
          threshold_value?: number | null;
          hysteresis?: number;
          is_active_condition?: boolean;
          action_type?: "alert_only" | "device_command";
          action_device_id?: string | null;
          action_datastream_id?: string | null;
          action_value?: Json | null;
          severity?: AlertSeverity;
          cooldown_seconds?: number;
          is_enabled?: boolean;
          last_triggered_at?: string | null;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          device_id?: string;
          name?: string;
          rule_type?: AutomationRuleType;
          channel_key?: string | null;
          operator?: AutomationOperator | null;
          threshold_value?: number | null;
          hysteresis?: number;
          is_active_condition?: boolean;
          action_type?: "alert_only" | "device_command";
          action_device_id?: string | null;
          action_datastream_id?: string | null;
          action_value?: Json | null;
          severity?: AlertSeverity;
          cooldown_seconds?: number;
          is_enabled?: boolean;
          last_triggered_at?: string | null;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      alert_events: {
        Row: {
          id: number;
          project_id: string;
          rule_id: string | null;
          device_id: string | null;
          severity: AlertSeverity;
          title: string;
          message: string;
          metric_value: number | null;
          acknowledged_at: string | null;
          acknowledged_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: never;
          project_id: string;
          rule_id?: string | null;
          device_id?: string | null;
          severity: AlertSeverity;
          title: string;
          message: string;
          metric_value?: number | null;
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: never;
          project_id?: string;
          rule_id?: string | null;
          device_id?: string | null;
          severity?: AlertSeverity;
          title?: string;
          message?: string;
          metric_value?: number | null;
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      device_schedules: {
        Row: {
          id: string;
          project_id: string;
          device_id: string;
          datastream_id: string;
          name: string;
          channel_key: string;
          target_value: Json;
          interval_minutes: number;
          timezone: string;
          last_execution_mode: "manual" | "cron_dispatch" | null;
          is_enabled: boolean;
          safety_acknowledged: boolean;
          next_run_at: string;
          last_run_at: string | null;
          last_command_id: string | null;
          last_run_status: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          device_id: string;
          datastream_id: string;
          name: string;
          channel_key: string;
          target_value: Json;
          interval_minutes?: number;
          timezone?: string;
          last_execution_mode?: "manual" | "cron_dispatch" | null;
          is_enabled?: boolean;
          safety_acknowledged?: boolean;
          next_run_at?: string;
          last_run_at?: string | null;
          last_command_id?: string | null;
          last_run_status?: string | null;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          device_id?: string;
          datastream_id?: string;
          name?: string;
          channel_key?: string;
          target_value?: Json;
          interval_minutes?: number;
          timezone?: string;
          last_execution_mode?: "manual" | "cron_dispatch" | null;
          is_enabled?: boolean;
          safety_acknowledged?: boolean;
          next_run_at?: string;
          last_run_at?: string | null;
          last_command_id?: string | null;
          last_run_status?: string | null;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      automation_executions: {
        Row: {
          id: number;
          project_id: string;
          rule_id: string | null;
          device_id: string | null;
          status:
            | "triggered"
            | "action_queued"
            | "action_dispatched"
            | "suppressed_cooldown"
            | "suppressed_hysteresis"
            | "failed";
          trigger_value: number | null;
          command_id: string | null;
          message: string;
          created_at: string;
        };
        Insert: {
          id?: never;
          project_id: string;
          rule_id?: string | null;
          device_id?: string | null;
          status: string;
          trigger_value?: number | null;
          command_id?: string | null;
          message?: string;
          created_at?: string;
        };
        Update: {
          id?: never;
          status?: string;
          message?: string;
        };
        Relationships: [];
      };
      notification_preferences: {
        Row: {
          user_id: string;
          in_app_enabled: boolean;
          browser_push_opt_in: boolean;
          min_severity: AlertSeverity;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          in_app_enabled?: boolean;
          browser_push_opt_in?: boolean;
          min_severity?: AlertSeverity;
          updated_at?: string;
        };
        Update: {
          in_app_enabled?: boolean;
          browser_push_opt_in?: boolean;
          min_severity?: AlertSeverity;
          updated_at?: string;
        };
        Relationships: [];
      };
      firmware_sketches: {
        Row: {
          id: string;
          project_id: string;
          device_id: string | null;
          name: string;
          board_fqbn: "esp32:esp32:esp32";
          files: SketchFileEntry[];
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          device_id?: string | null;
          name: string;
          board_fqbn?: "esp32:esp32:esp32";
          files?: SketchFileEntry[];
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          device_id?: string | null;
          name?: string;
          board_fqbn?: "esp32:esp32:esp32";
          files?: SketchFileEntry[];
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      device_templates: {
        Row: {
          id: string;
          project_id: string;
          name: string;
          description: string;
          category: string;
          hardware_type: HardwareType;
          datastreams_spec: Json;
          widgets_spec: Json;
          firmware_example: string | null;
          version: number;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          name: string;
          description?: string;
          category?: string;
          hardware_type?: HardwareType;
          datastreams_spec?: Json;
          widgets_spec?: Json;
          firmware_example?: string | null;
          version?: number;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          name?: string;
          description?: string;
          category?: string;
          hardware_type?: HardwareType;
          datastreams_spec?: Json;
          widgets_spec?: Json;
          firmware_example?: string | null;
          version?: number;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      cloud_build_jobs: {
        Row: {
          id: string;
          project_id: string;
          user_id: string;
          board_fqbn: "esp32:esp32:esp32";
          status: CloudBuildStatus;
          sandbox_id: string | null;
          snapshot_id: string | null;
          wall_ms: number;
          active_cpu_ms: number;
          memory_mb: number;
          egress_bytes: number;
          binary_bytes: number;
          error_message: string | null;
          created_at: string;
          completed_at: string | null;
        };
        Insert: {
          id?: string;
          project_id: string;
          user_id: string;
          board_fqbn?: "esp32:esp32:esp32";
          status?: CloudBuildStatus;
          sandbox_id?: string | null;
          snapshot_id?: string | null;
          wall_ms?: number;
          active_cpu_ms?: number;
          memory_mb?: number;
          egress_bytes?: number;
          binary_bytes?: number;
          error_message?: string | null;
          created_at?: string;
          completed_at?: string | null;
        };
        Update: {
          status?: CloudBuildStatus;
          sandbox_id?: string | null;
          snapshot_id?: string | null;
          wall_ms?: number;
          active_cpu_ms?: number;
          memory_mb?: number;
          egress_bytes?: number;
          binary_bytes?: number;
          error_message?: string | null;
          completed_at?: string | null;
        };
        Relationships: [];
      };
      device_hardware_mappings: {
        Row: {
          id: string;
          project_id: string;
          device_id: string;
          datastream_id: string | null;
          component_type: HardwareComponentType;
          display_name: string;
          channel_key: string;
          gpio_pin: number | null;
          pins: number[];
          direction: DatastreamDirection;
          data_type: DatastreamDataType;
          active_low: boolean;
          initial_state: HardwareInitialState;
          failsafe_mode: HardwareFailsafeMode;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          device_id: string;
          datastream_id?: string | null;
          component_type: HardwareComponentType;
          display_name: string;
          channel_key: string;
          gpio_pin?: number | null;
          pins?: number[];
          direction: DatastreamDirection;
          data_type: DatastreamDataType;
          active_low?: boolean;
          initial_state?: HardwareInitialState;
          failsafe_mode?: HardwareFailsafeMode;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          datastream_id?: string | null;
          component_type?: HardwareComponentType;
          display_name?: string;
          channel_key?: string;
          gpio_pin?: number | null;
          pins?: number[];
          direction?: DatastreamDirection;
          data_type?: DatastreamDataType;
          active_low?: boolean;
          initial_state?: HardwareInitialState;
          failsafe_mode?: HardwareFailsafeMode;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_project_member: {
        Args: { p_project_id: string };
        Returns: boolean;
      };
      is_project_owner: {
        Args: { p_project_id: string };
        Returns: boolean;
      };
      is_device_member: {
        Args: { p_device_id: string };
        Returns: boolean;
      };
      is_device_owner: {
        Args: { p_device_id: string };
        Returns: boolean;
      };
      expire_overdue_commands: {
        Args: { p_device_id: string };
        Returns: number;
      };
      create_device_command: {
        Args: {
          p_device_id: string;
          p_channel_key: string;
          p_value: Json;
          p_ttl_seconds?: number;
          p_idempotency_key?: string | null;
        };
        Returns: Json;
      };
      mark_device_command_dispatch: {
        Args: {
          p_command_id: string;
          p_success: boolean;
          p_error_code?: string | null;
        };
        Returns: Database["public"]["Tables"]["commands"]["Row"];
      };
      save_dashboard_widgets: {
        Args: {
          p_dashboard_id: string;
          p_widgets: Json;
        };
        Returns: Database["public"]["Tables"]["widgets"]["Row"][];
      };
      acknowledge_alert_event: {
        Args: {
          p_alert_id: number;
        };
        Returns: Json;
      };
      get_cloud_build_quota_status: {
        Args: Record<string, never>;
        Returns: Json;
      };
      reserve_cloud_build_job: {
        Args: {
          p_project_id: string;
          p_board_fqbn?: string;
        };
        Returns: Json;
      };
      complete_cloud_build_job: {
        Args: {
          p_job_id: string;
          p_status: string;
          p_sandbox_id?: string | null;
          p_snapshot_id?: string | null;
          p_wall_ms?: number;
          p_active_cpu_ms?: number;
          p_memory_mb?: number;
          p_egress_bytes?: number;
          p_binary_bytes?: number;
          p_error_message?: string | null;
        };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
export type ProjectRow = Database["public"]["Tables"]["projects"]["Row"];
export type ProjectMemberRow = Database["public"]["Tables"]["project_members"]["Row"];
export type DeviceRow = Database["public"]["Tables"]["devices"]["Row"];
export type DatastreamRow = Database["public"]["Tables"]["datastreams"]["Row"];
export type TelemetryRow = Database["public"]["Tables"]["telemetry"]["Row"];
export type DeviceStateRow = Database["public"]["Tables"]["device_state"]["Row"];
export type UsageDailyRow = Database["public"]["Tables"]["usage_daily"]["Row"];
export type DashboardRow = Database["public"]["Tables"]["dashboards"]["Row"];
export type CommandRow = Database["public"]["Tables"]["commands"]["Row"];
export type WidgetRow = Database["public"]["Tables"]["widgets"]["Row"];
export type EventRow = Database["public"]["Tables"]["events"]["Row"];
export type AutomationRuleRow = Database["public"]["Tables"]["automation_rules"]["Row"];
export type AlertEventRow = Database["public"]["Tables"]["alert_events"]["Row"];
export type DeviceScheduleRow = Database["public"]["Tables"]["device_schedules"]["Row"];
export type FirmwareSketchRow = Database["public"]["Tables"]["firmware_sketches"]["Row"];
export type DeviceTemplateRow = Database["public"]["Tables"]["device_templates"]["Row"];
export type AutomationExecutionRow = Database["public"]["Tables"]["automation_executions"]["Row"];
export type NotificationPreferencesRow = Database["public"]["Tables"]["notification_preferences"]["Row"];
export type CloudBuildJobRow = Database["public"]["Tables"]["cloud_build_jobs"]["Row"];
export type DeviceHardwareMappingRow = Database["public"]["Tables"]["device_hardware_mappings"]["Row"];
