import { Database as SqlDatabase } from 'sql.js';

export interface Migration {
  version: number;
  name: string;
  up: (db: SqlDatabase) => void;
}

export const migrations: Migration[] = [
  {
    version: 1,
    name: '001_create_initial_schema',
    up: (db: SqlDatabase) => {
      // 1. Users table
      db.run(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          username TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'user',
          created_at TEXT NOT NULL
        );
      `);

      // 2. Services / URLs table
      db.run(`
        CREATE TABLE IF NOT EXISTS services (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          url TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'General',
          description TEXT DEFAULT '',
          icon TEXT DEFAULT 'globe',
          tags TEXT DEFAULT '[]',
          status TEXT NOT NULL DEFAULT 'checking',
          last_status_code INTEGER DEFAULT 0,
          last_response_time_ms INTEGER DEFAULT 0,
          last_checked_at TEXT,
          uptime_percentage REAL DEFAULT 100.0,
          total_checks INTEGER DEFAULT 0,
          successful_checks INTEGER DEFAULT 0,
          created_at TEXT NOT NULL,
          user_id TEXT NOT NULL DEFAULT 'admin'
        );
      `);

      // 3. Health check history table
      db.run(`
        CREATE TABLE IF NOT EXISTS check_history (
          id TEXT PRIMARY KEY,
          service_id TEXT NOT NULL,
          status TEXT NOT NULL,
          status_code INTEGER,
          response_time_ms INTEGER,
          checked_at TEXT NOT NULL,
          error_message TEXT,
          FOREIGN KEY(service_id) REFERENCES services(id) ON DELETE CASCADE
        );
      `);

      // 4. API keys table for external Hermes Agent / integrations
      db.run(`
        CREATE TABLE IF NOT EXISTS api_keys (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          key TEXT UNIQUE NOT NULL,
          created_at TEXT NOT NULL,
          last_used_at TEXT
        );
      `);

      // 5. Audit logs table
      db.run(`
        CREATE TABLE IF NOT EXISTS audit_logs (
          id TEXT PRIMARY KEY,
          action TEXT NOT NULL,
          details TEXT,
          timestamp TEXT NOT NULL
        );
      `);

      // 6. Performance indexes
      db.run(`
        CREATE INDEX IF NOT EXISTS idx_services_category ON services(category);
        CREATE INDEX IF NOT EXISTS idx_services_status ON services(status);
        CREATE INDEX IF NOT EXISTS idx_check_history_service_id ON check_history(service_id);
        CREATE INDEX IF NOT EXISTS idx_check_history_checked_at ON check_history(checked_at);
        CREATE INDEX IF NOT EXISTS idx_api_keys_key ON api_keys(key);
      `);
    },
  },
  {
    version: 2,
    name: '002_add_folders_and_settings',
    up: (db: SqlDatabase) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS folders (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          color TEXT NOT NULL DEFAULT 'emerald',
          icon TEXT NOT NULL DEFAULT 'folder',
          description TEXT DEFAULT '',
          created_at TEXT NOT NULL
        );
      `);

      // Add folder_id to services if not present
      const colsRes = db.exec("PRAGMA table_info(services)");
      const hasFolderId = colsRes[0]?.values?.some((row) => row[1] === 'folder_id') ?? false;
      if (!hasFolderId) {
        db.run(`ALTER TABLE services ADD COLUMN folder_id TEXT DEFAULT NULL;`);
      }

      db.run(`CREATE INDEX IF NOT EXISTS idx_services_folder_id ON services(folder_id);`);

      db.run(`
        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 3,
    name: '003_create_categories_master',
    up: (db: SqlDatabase) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS categories (
          id TEXT PRIMARY KEY,
          name TEXT UNIQUE NOT NULL,
          color TEXT NOT NULL DEFAULT 'slate',
          created_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 4,
    name: '004_add_check_config_ssl_pins_and_order',
    up: (db: SqlDatabase) => {
      const addColIfMissing = (table: string, col: string, def: string) => {
        const res = db.exec(`PRAGMA table_info(${table})`);
        const exists = res[0]?.values?.some((row) => row[1] === col) ?? false;
        if (!exists) {
          db.run(`ALTER TABLE ${table} ADD COLUMN ${col} ${def};`);
        }
      };

      addColIfMissing('services', 'check_path', "TEXT DEFAULT ''");
      addColIfMissing('services', 'check_method', "TEXT DEFAULT 'GET'");
      addColIfMissing('services', 'expected_status_codes', "TEXT DEFAULT '200-399'");
      addColIfMissing('services', 'latency_threshold_ms', 'INTEGER DEFAULT 1400');
      addColIfMissing('services', 'is_pinned', 'INTEGER DEFAULT 0');
      addColIfMissing('services', 'sort_order', 'INTEGER DEFAULT 0');
      addColIfMissing('services', 'ssl_days_remaining', 'INTEGER DEFAULT NULL');
      addColIfMissing('services', 'ssl_expires_at', 'TEXT DEFAULT NULL');

      addColIfMissing('folders', 'sort_order', 'INTEGER DEFAULT 0');
    },
  },
  {
    version: 5,
    name: '005_create_connections_vault',
    up: (db: SqlDatabase) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS connections_vault (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          type TEXT NOT NULL,
          base_url TEXT DEFAULT '',
          model TEXT DEFAULT '',
          encrypted_secret TEXT DEFAULT '',
          secret_hint TEXT DEFAULT '',
          enabled INTEGER DEFAULT 1,
          last_status TEXT DEFAULT 'unknown',
          last_checked_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      db.run(`CREATE INDEX IF NOT EXISTS idx_connections_vault_type ON connections_vault(type);`);
    },
  },
  {
    version: 6,
    name: '006_create_crm_rules',
    up: (db: SqlDatabase) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS crm_rules (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          inbox_id INTEGER DEFAULT 0,
          hermes_profile TEXT DEFAULT 'default',
          system_prompt TEXT DEFAULT '',
          auto_reply INTEGER DEFAULT 0,
          private_note INTEGER DEFAULT 1,
          enabled INTEGER DEFAULT 1,
          created_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 7,
    name: '007_create_agent_tasks',
    up: (db: SqlDatabase) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS agent_tasks (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          agent_profile TEXT NOT NULL DEFAULT 'default',
          target_program TEXT DEFAULT '',
          prompt TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'working',
          agent_output TEXT DEFAULT '',
          approved_by TEXT DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      db.run(`CREATE INDEX IF NOT EXISTS idx_agent_tasks_status ON agent_tasks(status);`);
    },
  },
  {
    version: 8,
    name: '008_create_procurement_requests',
    up: (db: SqlDatabase) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS procurement_requests (
          id TEXT PRIMARY KEY,
          product_query TEXT NOT NULL,
          quantity INTEGER DEFAULT 1,
          target_budget REAL DEFAULT 0,
          source TEXT NOT NULL DEFAULT 'both',
          agent_profile TEXT NOT NULL DEFAULT 'marcos',
          status TEXT NOT NULL DEFAULT 'searching',
          results_json TEXT DEFAULT '[]',
          agent_recommendation TEXT DEFAULT '',
          approved_by TEXT DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      db.run(`CREATE INDEX IF NOT EXISTS idx_procurement_status ON procurement_requests(status);`);
    },
  },
  {
    version: 9,
    name: '009_add_procurement_step_and_selection',
    up: (db: SqlDatabase) => {
      const addColIfMissing = (table: string, col: string, def: string) => {
        const res = db.exec(`PRAGMA table_info(${table})`);
        const exists = res[0]?.values?.some((row) => row[1] === col) ?? false;
        if (!exists) {
          db.run(`ALTER TABLE ${table} ADD COLUMN ${col} ${def};`);
        }
      };
      addColIfMissing('procurement_requests', 'current_step', "TEXT DEFAULT 'apify'");
      addColIfMissing('procurement_requests', 'selected_product_url', "TEXT DEFAULT ''");
    },
  },
  {
    version: 10,
    name: '010_add_price_history_margin_and_erp_sync',
    up: (db: SqlDatabase) => {
      const addColIfMissing = (table: string, col: string, def: string) => {
        const res = db.exec(`PRAGMA table_info(${table})`);
        const exists = res[0]?.values?.some((row) => row[1] === col) ?? false;
        if (!exists) {
          db.run(`ALTER TABLE ${table} ADD COLUMN ${col} ${def};`);
        }
      };

      addColIfMissing('procurement_requests', 'shipping_cost', 'REAL DEFAULT 0');
      addColIfMissing('procurement_requests', 'margin_pct', 'REAL DEFAULT 35');
      addColIfMissing('procurement_requests', 'idempresa', 'INTEGER DEFAULT 1');
      addColIfMissing('procurement_requests', 'erp_order_code', "TEXT DEFAULT ''");
      addColIfMissing('procurement_requests', 'erp_sync_status', "TEXT DEFAULT ''");

      db.run(`
        CREATE TABLE IF NOT EXISTS price_history (
          id TEXT PRIMARY KEY,
          query_key TEXT NOT NULL,
          product_title TEXT NOT NULL,
          source TEXT NOT NULL,
          unit_price REAL NOT NULL,
          url TEXT DEFAULT '',
          recorded_at TEXT NOT NULL
        );
      `);
      db.run(`CREATE INDEX IF NOT EXISTS idx_price_history_query_key ON price_history(query_key);`);
    },
  },
  {
    version: 11,
    name: '011_create_enterprise_departments_and_a2a_workflows',
    up: (db: SqlDatabase) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS department_policies (
          id TEXT PRIMARY KEY,
          code TEXT NOT NULL,
          name TEXT NOT NULL,
          autonomy_level TEXT NOT NULL DEFAULT 'supervisado',
          perm_erp TEXT NOT NULL DEFAULT 'No',
          perm_crm TEXT NOT NULL DEFAULT 'No',
          perm_email TEXT NOT NULL DEFAULT 'Sí',
          perm_infra TEXT NOT NULL DEFAULT 'No',
          agents_json TEXT NOT NULL DEFAULT '[]',
          system_prompt TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL
        );
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS inter_dept_workflows (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          request_text TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'running',
          current_step_idx INTEGER DEFAULT 0,
          steps_json TEXT NOT NULL DEFAULT '[]',
          final_proposal TEXT DEFAULT '',
          approved_by TEXT DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS inter_dept_messages (
          id TEXT PRIMARY KEY,
          workflow_id TEXT DEFAULT '',
          from_dept TEXT NOT NULL,
          from_agent TEXT NOT NULL,
          to_dept TEXT NOT NULL,
          to_agent TEXT NOT NULL,
          message TEXT NOT NULL,
          response TEXT DEFAULT '',
          status TEXT NOT NULL DEFAULT 'working',
          created_at TEXT NOT NULL
        );
      `);
      db.run(`CREATE INDEX IF NOT EXISTS idx_inter_dept_msg_wf ON inter_dept_messages(workflow_id);`);
    },
  },
  {
    version: 12,
    name: '012_create_agent_skills_table',
    up: (db: SqlDatabase) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS agent_skills (
          profile TEXT PRIMARY KEY,
          dept_id TEXT NOT NULL,
          role TEXT NOT NULL,
          skills_tags_json TEXT NOT NULL DEFAULT '[]',
          source_repos_json TEXT NOT NULL DEFAULT '[]',
          system_prompt TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL
        );
      `);
      // Refresh department defaults on v12 upgrade so repo-backed prompts take effect cleanly
      db.run(`DELETE FROM department_policies;`);
    },
  },
  {
    version: 13,
    name: '013_orient_legal_dominican_republic',
    up: (db: SqlDatabase) => {
      db.run(`DELETE FROM department_policies WHERE id = 'dept_legal';`);
      db.run(`DELETE FROM agent_skills WHERE profile = 'legal';`);
    },
  },
  {
    version: 14,
    name: '014_add_procurement_5step_erp_guide',
    up: (db: SqlDatabase) => {
      db.run(`DELETE FROM department_policies WHERE id = 'dept_procurement';`);
      db.run(`DELETE FROM agent_skills WHERE profile IN ('marcos', 'rodrigo', 'daniel');`);
    },
  },
  {
    version: 15,
    name: '015_create_legal_deadlines_table',
    up: (db: SqlDatabase) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS legal_deadlines (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          counterparty TEXT DEFAULT '',
          rnc TEXT DEFAULT '',
          doc_type TEXT NOT NULL DEFAULT 'Contrato',
          expires_at TEXT NOT NULL,
          auto_renew INTEGER DEFAULT 0,
          notice_days INTEGER DEFAULT 30,
          notes TEXT DEFAULT '',
          status TEXT NOT NULL DEFAULT 'vigente',
          created_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 16,
    name: '016_create_email_messages_table',
    up: (db: SqlDatabase) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS email_messages (
          id TEXT PRIMARY KEY,
          direction TEXT NOT NULL DEFAULT 'inbound',
          from_email TEXT NOT NULL,
          to_email TEXT NOT NULL,
          subject TEXT NOT NULL,
          body_text TEXT NOT NULL,
          dept_id TEXT DEFAULT 'dept_sales',
          agent_profile TEXT DEFAULT 'valeria',
          ai_draft TEXT DEFAULT '',
          status TEXT NOT NULL DEFAULT 'unread',
          resend_id TEXT DEFAULT '',
          approved_by TEXT DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 17,
    name: '017_create_email_signatures_table',
    up: (db: SqlDatabase) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS email_signatures (
          profile TEXT PRIMARY KEY,
          full_name TEXT NOT NULL,
          title TEXT NOT NULL,
          email TEXT NOT NULL,
          phone TEXT NOT NULL,
          website TEXT NOT NULL,
          company_note TEXT NOT NULL,
          dept_id TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 18,
    name: '018_department_ops_and_approvals',
    up: (db: SqlDatabase) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS saas_subscriptions (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          provider TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'Infra',
          billing_cycle TEXT NOT NULL DEFAULT 'monthly',
          amount_usd REAL NOT NULL DEFAULT 0,
          renewal_date TEXT NOT NULL,
          auto_renew INTEGER NOT NULL DEFAULT 1,
          notes TEXT DEFAULT '',
          active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS sales_quotes (
          id TEXT PRIMARY KEY,
          quote_number TEXT NOT NULL,
          client_name TEXT NOT NULL,
          client_email TEXT NOT NULL,
          client_rnc TEXT DEFAULT '',
          items_json TEXT NOT NULL DEFAULT '[]',
          subtotal REAL NOT NULL DEFAULT 0,
          itbis REAL NOT NULL DEFAULT 0,
          total REAL NOT NULL DEFAULT 0,
          margin_pct REAL NOT NULL DEFAULT 30,
          notes TEXT DEFAULT '',
          status TEXT NOT NULL DEFAULT 'draft',
          agent_profile TEXT NOT NULL DEFAULT 'valeria',
          email_sent_at TEXT DEFAULT '',
          follow_up_count INTEGER NOT NULL DEFAULT 0,
          last_follow_up_at TEXT DEFAULT '',
          created_by TEXT DEFAULT 'admin',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS marketing_content (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          channel TEXT NOT NULL DEFAULT 'ghost',
          status TEXT NOT NULL DEFAULT 'draft',
          content_body TEXT NOT NULL DEFAULT '',
          hooks_json TEXT NOT NULL DEFAULT '[]',
          agent_profile TEXT NOT NULL DEFAULT 'steven',
          ghost_post_url TEXT DEFAULT '',
          scheduled_for TEXT DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS approval_tokens (
          token TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          target_id TEXT NOT NULL,
          action TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          used_at TEXT DEFAULT '',
          created_at TEXT NOT NULL
        );
      `);
    },
  },
];

/**
 * Runs all pending migrations against the SQLite database.
 * Tracks applied migrations in the schema_migrations table.
 */
export function runMigrations(db: SqlDatabase): void {
  // Ensure schema_migrations table exists
  db.run(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  // Query applied migrations
  const appliedVersions = new Set<number>();
  try {
    const res = db.exec("SELECT version FROM schema_migrations");
    if (res.length > 0 && res[0].values) {
      for (const row of res[0].values) {
        appliedVersions.add(Number(row[0]));
      }
    }
  } catch (err) {
    console.error('Error querying schema_migrations:', err);
  }

  // Apply pending migrations in order
  for (const migration of migrations) {
    if (!appliedVersions.has(migration.version)) {
      console.log(`[SQLite Migration] Applying migration ${migration.version}: ${migration.name}...`);
      try {
        migration.up(db);
        const now = new Date().toISOString();
        db.run(
          "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
          [migration.version, migration.name, now]
        );
        console.log(`[SQLite Migration] Migration ${migration.version} successfully applied.`);
      } catch (err) {
        console.error(`[SQLite Migration] Fatal error applying migration ${migration.version}:`, err);
        throw err;
      }
    }
  }
}
