/**
 * Sync discovered projects and markdown memory files into Memwyre via REST API.
 */
export async function syncMemoriesToMemwyre({ apiBase, token, files, onProgress }) {
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  const existingProjects = new Map(); // lower(name) -> id
  async function refreshProjects() {
    try {
      const res = await fetch(`${apiBase}/projects/`, { headers });
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list)) {
          for (const proj of list) {
            if (proj?.name && proj?.id) {
              existingProjects.set(proj.name.trim().toLowerCase(), proj.id);
            }
          }
        }
      }
    } catch {
      // Proceed; memory creation falls back to default project if needed
    }
  }

  await refreshProjects();

  // Fetch existing memory titles to make re-runs idempotent
  const existingTitles = new Set();
  try {
    const memRes = await fetch(`${apiBase}/memory/?limit=200`, { headers });
    if (memRes.ok) {
      const memList = await memRes.json();
      if (Array.isArray(memList)) {
        for (const m of memList) {
          if (m?.title) existingTitles.add(m.title.trim().toLowerCase());
        }
      }
    }
  } catch {
    // Non-fatal
  }

  // Ensure named projects exist (skip 'Global' -> maps to default project_id: null)
  const uniqueProjects = [
    ...new Set(
      files
        .map((f) => f.project)
        .filter((p) => p && p !== 'Global')
        .map((p) => p.trim().slice(0, 100))
    ),
  ];
  let projectsCreated = 0;

  for (const projName of uniqueProjects) {
    const key = projName.toLowerCase();
    if (existingProjects.has(key)) continue;

    try {
      const createRes = await fetch(`${apiBase}/projects/`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: projName,
          description: 'Auto-discovered during Memwyre CLI onboarding',
        }),
      });
      if (createRes.ok) {
        const created = await createRes.json();
        if (created?.id) {
          existingProjects.set(key, created.id);
          projectsCreated++;
        }
      } else if (createRes.status === 409) {
        await refreshProjects();
      }
    } catch {
      // Non-fatal: memories will fall back to default project
    }
  }

  let syncedCount = 0;
  let skippedCount = 0;
  let quotaStopped = false;
  let authFailed = false;
  const errors = [];

  for (let i = 0; i < files.length; i++) {
    if (quotaStopped || authFailed) {
      skippedCount += files.length - i;
      break;
    }

    const file = files[i];
    const memoryTitle = `${file.title} (${file.fileName})`;
    if (existingTitles.has(memoryTitle.trim().toLowerCase())) {
      skippedCount++;
      continue;
    }

    const projKey = file.project && file.project !== 'Global' ? file.project.trim().slice(0, 100).toLowerCase() : null;
    const projectId = projKey ? existingProjects.get(projKey) ?? null : null;

    if (onProgress) {
      onProgress(i + 1, files.length, file);
    }

    try {
      const res = await fetch(`${apiBase}/memory/`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: memoryTitle,
          content: file.content,
          project_id: projectId,
          source_app: file.sourceApp,
          interaction_type: 'memory_file',
          tags: ['onboarding-import', file.sourceApp],
        }),
      });

      if (res.ok) {
        syncedCount++;
        existingTitles.add(memoryTitle.trim().toLowerCase());
      } else if (res.status === 401) {
        authFailed = true;
        skippedCount++;
        errors.push('Authentication failed (401). Please re-run `npx -y install-memwyre` to log in again.');
      } else if (res.status === 402 || res.status === 403 || res.status === 429) {
        quotaStopped = true;
        skippedCount++;
        const errText = await res.text().catch(() => '');
        errors.push(`Reached plan limit after ${syncedCount} memories (${res.status}): ${errText.slice(0, 120)}`);
      } else {
        skippedCount++;
        errors.push(`Failed ${file.fileName} (${res.status})`);
      }
    } catch (err) {
      skippedCount++;
      errors.push(`Failed ${file.fileName}: ${err.message}`);
    }
  }

  return {
    syncedCount,
    skippedCount,
    projectsCreated,
    totalProjectsMapped: existingProjects.size,
    quotaStopped,
    authFailed,
    errors,
  };
}
