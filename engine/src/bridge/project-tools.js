// Bind this thread to exactly one project and one live lease, using the same
// MCP schemas, render receipts, scope and quality checks as the desktop client.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createPptMcp } from '../mcp.js';
import { client } from '../client.js';
import { PACKAGE_VERSION } from '../identity.js';
import { jobImages } from './image-generation.js';
import { RuntimeError } from '../runtime/deck.js';

const generate = {
  name:'zppt_generate_image',
  description:'Generate one optional creative illustration through the Studio selection. Requires context.image_generation for this job. Use the returned src as a project asset. Only send a visual description, no private details, quotes from files or credentials. Never use for evidence.',
  inputSchema:{type:'object',additionalProperties:false,properties:{prompt:{type:'string',minLength:1,maxLength:2000}},required:['prompt']},
};

const allowed = new Set([
  'get_deck', 'chart_design', 'label_parts', 'workspace_files', 'powerpoint_effects', 'apply_ops', 'list_components', 'add_component', 'list_attachments',
  'read_attachment', 'attachment_to_asset', 'visual_styles', 'pick_image', 'image_capabilities',
  'search_images', 'fetch_image', 'add_image', 'live_status', 'update_job', 'post_message',
  'list_recipes', 'load_recipes', 'design_plan', 'record_recipe_use', 'verify_recipe_use',
  'close_design_plan', 'compose_visual', 'visual_review', 'validate', 'render_slide', 'export_pptx',
].map(n => 'zppt_' + n));

export const denied = text => ({ success: false, contentItems: [{ type: 'inputText', text }] });

export async function projectTools(info, project, owner, identity = { agent_id:'codex', name:'Codex' }) {
  const [a,b] = InMemoryTransport.createLinkedPair();
  const session = new Client({ name: 'zuoyi-studio', version: PACKAGE_VERSION });
  const service = createPptMcp({
    connection: client(info, { transport: 'bridge' }),
    identity,
  });
  const close = () => Promise.allSettled([session.close(), service.close()]);
  try {
    await service.connect(b);
    await session.connect(a);
    const { tools } = await session.listTools();
    const permitted = tools.filter(t => allowed.has(t.name));
    permitted.push(generate);
    const definitions = permitted.map(({ name, description, inputSchema }) =>
      ({ type: 'function', name, description, inputSchema }));
    return { definitions, close, async invoke({ tool, arguments: args, threadId, turnId }) {
      const live = owner();
      const job = live && project.jobs.find(j => j.id === live.job);
      const def = permitted.find(t => t.name === tool);
      if (!def || !args || !job || live.cancelled || threadId !== live.thread || turnId !== live.turn ||
          job.lease?.agent_id !== identity.agent_id || job.lease.session_id !== live.session ||
          !['claimed','running'].includes(job.status)) return denied('No active Studio job for this tool.');
      if ((args.project && args.project !== project.id) || (args.job_id && args.job_id !== job.id))
        return denied('Use the current Studio project and job only.');
      if (args.plan_id && args.plan_id !== job.design_plan_id) return denied('Wrong design plan.');
      if (tool === generate.name) {
        const images = jobImages(project,job,live.session);
        if (!images) return denied('This job has no image generation authorization.');
        try {
          const {src,width,height} = await images.render(args.prompt);
          if (owner() !== live || live.cancelled) return denied('Studio job ended.');
          return {success:true,contentItems:[{type:'inputText',text:JSON.stringify({src,width,height,kind:'generated'})}]};
        } catch(e) { return denied(e instanceof RuntimeError ? e.message : 'Image generation failed.'); }
      }
      if (job.animation_brief?.media==='local' &&
          ['zppt_search_images','zppt_pick_image','zppt_fetch_image','zppt_add_image'].includes(tool))
        return denied('Only existing project assets, workspace files or authorized job attachments for this request.');
      if (tool === 'zppt_add_image' && args.path) return denied('Use image data or an approved job attachment.');
      if (tool === 'zppt_export_pptx' && args.force) return denied('Fix validation errors before exporting.');
      const fields = def.inputSchema.properties || {};
      const bound = { ...args };
      if (fields.project) bound.project = project.id;
      if (fields.job_id) bound.job_id = job.id;
      const r = await session.callTool({ name: tool, arguments: bound }, undefined, { timeout: 130000 });
      if (tool === 'zppt_image_capabilities' && !r.isError) {
        const images = jobImages(project,job,live.session);
        if (images) {
          const capabilities = JSON.parse(r.content[0].text);
          capabilities.generate = [{id:generate.name,name:images.model,available:true}];
          capabilities.generate_available = true;
          capabilities.agent_tools = generate.description;
          r.content[0].text = JSON.stringify(capabilities);
        }
      }
      const contentItems = r.content.map(c => c.type === 'image'
        ? { type: 'inputImage', imageUrl: 'data:' + c.mimeType + ';base64,' + c.data }
        : { type: 'inputText', text: c.text || '' });
      return { success: !r.isError, contentItems };
    } };
  } catch (err) { await close(); throw err; }
}
