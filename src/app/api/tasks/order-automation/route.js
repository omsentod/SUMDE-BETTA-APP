import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import {
  getOrderAutomationSetting,
  saveOrderAutomationSetting,
} from '@/lib/orderTaskAutomation';
import { requireInternalStaff, requirePermission } from '@/lib/permissions';
import { handleTaskApiError } from '@/lib/taskValidation';
import { broadcastTasksSync } from '@/lib/tasksRealtime';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    await requireInternalStaff(request);
    const setting = await getOrderAutomationSetting(prisma);
    return NextResponse.json({ setting });
  } catch (error) {
    return handleTaskApiError(error, 'GET /api/tasks/order-automation');
  }
}

export async function PUT(request) {
  try {
    const session = await requirePermission(request, ['schedules:update', 'tasks:update']);
    const body = await request.json();
    const setting = await saveOrderAutomationSetting(prisma, body, session.id);
    await broadcastTasksSync('tasks', 'order_automation_updated');
    return NextResponse.json({ ok: true, setting });
  } catch (error) {
    return handleTaskApiError(error, 'PUT /api/tasks/order-automation');
  }
}
