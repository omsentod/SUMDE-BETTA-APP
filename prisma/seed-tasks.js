import pkg from '@prisma/client';
import {
  DEFAULT_SCHEDULES,
  DEFAULT_SHIFTS,
  INITIAL_TASKS,
  STAFF_MEMBERS,
} from '../src/data/dummyTasks.js';

const { PrismaClient } = pkg;
const prisma = new PrismaClient();

async function main() {
  console.log('Seeding FarmShift, FarmSchedule, and FarmTask...');

  for (const shift of DEFAULT_SHIFTS) {
    await prisma.farmShift.upsert({
      where: { id: shift.id },
      update: {
        name: shift.name,
        subtitle: shift.subtitle,
        startTime: shift.startTime,
        endTime: shift.endTime,
        color: shift.color,
        orderIndex: shift.orderIndex,
      },
      create: shift,
    });
  }

  for (const schedule of DEFAULT_SCHEDULES) {
    await prisma.farmSchedule.upsert({
      where: { id: schedule.id },
      update: {
        shiftId: schedule.shiftId,
        time: schedule.time,
        title: schedule.title,
        description: schedule.description,
        division: schedule.division,
        picName: schedule.picName,
        location: schedule.location,
        isActive: schedule.isActive,
        orderIndex: schedule.orderIndex,
      },
      create: schedule,
    });
  }

  for (let i = 0; i < INITIAL_TASKS.length; i += 1) {
    const task = INITIAL_TASKS[i];
    const assigned = task.assignedTo || STAFF_MEMBERS[0];

    await prisma.farmTask.upsert({
      where: { id: task.id },
      update: {
        title: task.title,
        description: task.description || '',
        division: task.division || 'BREEDER',
        taskType: task.taskType || 'ROUTINE',
        priority: task.priority || 'NORMAL',
        status: task.status || 'TODO',
        dueDate: task.dueDate || null,
        routineSchedule: task.routineSchedule || null,
        assignedId: assigned.id || null,
        assignedName: assigned.name || 'Tim Farm',
        assignedRole: assigned.role || null,
        assignedInitial: assigned.initial || 'TF',
        location: task.location || null,
        actionRoute: task.actionRoute || null,
        actionLabel: task.actionLabel || null,
        systemMetric: task.systemMetric || null,
        batchInfo: task.batchInfo || null,
        alertBadge: task.alertBadge || null,
        completedAt: task.completedAt || null,
        completedTimestamp: task.status === 'COMPLETED' ? new Date() : null,
        orderIndex: i,
      },
      create: {
        id: task.id,
        title: task.title,
        description: task.description || '',
        division: task.division || 'BREEDER',
        taskType: task.taskType || 'ROUTINE',
        priority: task.priority || 'NORMAL',
        status: task.status || 'TODO',
        dueDate: task.dueDate || null,
        routineSchedule: task.routineSchedule || null,
        assignedId: assigned.id || null,
        assignedName: assigned.name || 'Tim Farm',
        assignedRole: assigned.role || null,
        assignedInitial: assigned.initial || 'TF',
        location: task.location || null,
        actionRoute: task.actionRoute || null,
        actionLabel: task.actionLabel || null,
        systemMetric: task.systemMetric || null,
        batchInfo: task.batchInfo || null,
        alertBadge: task.alertBadge || null,
        completedAt: task.completedAt || null,
        completedTimestamp: task.status === 'COMPLETED' ? new Date() : null,
        orderIndex: i,
      },
    });
  }

  console.log('Seed FarmShift, FarmSchedule, and FarmTask selesai.');
}

main()
  .catch((err) => {
    console.error('Error seeding tasks & schedules:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
