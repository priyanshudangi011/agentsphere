import { z } from 'zod';
export const roleSchema=z.enum(['ORG_OWNER','AI_BUILDER','WORKFLOW_OPERATOR','AUDITOR','PLATFORM_ADMIN']);
export const workflowNodeSchema=z.object({id:z.string().min(1),type:z.enum(['start','user_input','prompt','model','knowledge_retrieval','condition','tool','approval','transform','response','end']),config:z.record(z.string(), z.unknown()).default({})});
export const workflowSchema=z.object({nodes:z.array(workflowNodeSchema).min(2),edges:z.array(z.object({source:z.string(),target:z.string()}))});
export type Role=z.infer<typeof roleSchema>; export type WorkflowGraph=z.infer<typeof workflowSchema>;
