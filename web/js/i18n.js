// Words and formats for every language Daymate speaks.
//
// - Every piece of text on screen comes from t('key').
// - Dates and times use the browser's Intl formatter, so a family in Madrid
//   sees "16:30" and "lunes", and a family in Ohio sees "4:30 PM".
// - The week starts on the right day for the region.
// - Right-to-left languages are supported by the layout (the CSS uses
//   logical properties); add a dictionary below and list its code in RTL.

import { fromISODate, daysBetween } from './core/dates.js';

const en = {
  appName: 'Daymate',
  tagline: 'One family. One shared plan.',
  back: 'Back', close: 'Close', cancel: 'Cancel', save: 'Save', continue: 'Continue', done: 'Done',
  optional: 'optional', you: 'you', loading: 'One moment…', retry: 'Try again',

  'nav.today': 'Today', 'nav.family': 'Family', 'nav.reminders': 'Reminders', 'nav.add': 'Add',
  'nav.addSomething': 'Add something', 'nav.main': 'Main', 'nav.settings': 'You and settings',

  'kind.appointment': 'Appointment', 'kind.event': 'Event', 'kind.task': 'To do',
  'kind.reminder': 'To remember', 'kind.pickup': 'Pickup',

  'role.parent': 'Parent', 'role.child': 'Child', 'role.grandparent': 'Grandparent',
  'role.caregiver': 'Caregiver', 'role.other': 'Other',

  'access.everything': 'Everything',
  'access.everything.desc': 'Sees and changes the whole family plan. Good for parents.',
  'access.helper': 'Pickups and their own tasks',
  'access.helper.desc': 'Sees pickups and anything they are part of. Good for grandparents and sitters.',
  'access.own': 'Just their own plans',
  'access.own.desc': 'Sees only their own activities. Good for kids.',

  'timeLabel.morning': 'Morning', 'timeLabel.afternoon': 'Afternoon', 'timeLabel.evening': 'Evening',
  'timeLabel.tonight': 'Tonight', 'timeLabel.beforeSchool': 'Before school', 'timeLabel.afterSchool': 'After school',
  'timeLabel.beforeWork': 'Before work', 'timeLabel.afterWork': 'After work', 'timeLabel.lunch': 'Lunchtime',
  'timeLabel.dinner': 'Dinnertime', 'timeLabel.bedtime': 'Bedtime',

  'remind.none': 'No reminder', 'remind.atTime': 'At the time', 'remind.before30': '30 minutes before',
  'remind.morningOf': 'The morning of', 'remind.dayBefore': 'The day before',

  'repeat.none': 'Does not repeat', 'repeat.daily': 'Every day', 'repeat.weekdays': 'Weekdays (Mon–Fri)',
  'repeat.weekly': 'Every week', 'repeat.weeklyOn': 'Every {day}', 'repeat.from': '{repeat}, from {date}',
  'repeat.until': 'until {date}', 'field.repeat': 'Repeats', 'field.repeatUntil': 'Until <span class="muted">(optional)</span>',
  'item.deleteSeries': '“{title}” repeats. Delete just this day, or every time?',
  'item.deleteOne': 'Just this day', 'item.deleteAll': 'Every time',

  'push.title': 'Reminders on this device',
  'push.help': 'Daymate sends the daily check-in and the reminders meant for you to this device.',
  'push.on': 'Turn on reminders', 'push.off': 'Turn off reminders',
  'push.active': 'Reminders are on for this device.',
  'push.test': 'Send a test', 'push.testSent': 'Sent. Check your notifications.',
  'push.denied': 'Notifications are blocked for Daymate in this browser. Allow them in the browser settings, then try again.',
  'push.ios': 'On iPhone or iPad, first add Daymate to your Home Screen (Share, then “Add to Home Screen”) and open it from there.',
  'push.unsupported': 'This browser cannot show reminders.',
  'push.local': 'Reminders need the Daymate server, which is not connected in this preview.',
  'push.serverOff': 'Reminders are turned off on this server.',
  'push.failed': 'Reminders could not be turned on. Please try again.',
  'today.pushTitle': 'Want a nudge?',
  'today.pushText': 'Daymate can send the morning check-in and your reminders to this device.',
  'today.pushLater': 'Not now',

  'feed.title': 'See it in your calendar app',
  'feed.help': 'Add this private link to Apple Calendar, Google Calendar or Outlook as a subscribed calendar. It shows what you are allowed to see and updates by itself.',
  'feed.create': 'Make my calendar link', 'feed.copy': 'Copy link', 'feed.copied': 'Link copied',
  'feed.apple': 'Add to Apple Calendar', 'feed.new': 'Make a new link',
  'feed.google': 'Google Calendar: Other calendars → + → From URL, then paste the link.',
  'feed.local': 'Calendar links need the Daymate server.',

  'day.today': 'Today', 'day.tomorrow': 'Tomorrow', 'day.yesterday': 'Yesterday',
  'time.anytime': 'Any time',

  'welcome.title': 'Welcome to Daymate.',
  'welcome.sub': "Let's make remembering everything a little easier.",
  'welcome.start': 'Get started',
  'welcome.haveAccount': 'I already have an account',
  'welcome.sample': 'Just looking? Explore a sample family',
  'welcome.language': 'Language',
  'welcome.art': 'A family of four standing together under a warm sun, next to a shared checklist.',

  'signin.title': 'Welcome back',
  'signin.sub': 'Enter the family code from your invite. It looks like K7QP-2M4X.',
  'signin.label': 'Family code',
  'signin.submit': 'Open my family',
  'signin.help': 'No code? Ask the person who set up your family to send you an invite.',
  'signin.notFound': "That code didn't work. Check the letters and try again.",
  'signin.expired': 'That code has expired. Ask your family for a new one.',
  'signin.tooMany': 'Too many tries. Please wait a few minutes.',
  'signin.local': "Signing in needs the Daymate server, which isn't connected in this preview. You can explore the sample family instead.",
  'signin.joining': 'Opening your family…',
  'signin.switch': 'You are signed in as {name}. Switch to the family in this invite?',
  'signin.switchYes': 'Yes, switch',

  'setup.step': 'Step {n} of 2',
  'setup.title': 'Who is part of your family?',
  'setup.sub': 'Add the people you plan for. You can change this anytime.',
  'setup.familyName': 'Family name',
  'setup.familyNamePlaceholder': 'For example: The Park family',
  'setup.yourName': 'Your name',
  'setup.yourNamePlaceholder': 'Your first name',
  'setup.youAre': 'You are a',
  'setup.people': 'People in your home',
  'setup.addPerson': 'Add a person',
  'setup.remove': 'Remove {name}',
  'setup.noPeople': 'Add your kids, partner, or anyone else you plan for.',
  'setup.inviteTitle': 'Sharing the load?',
  'setup.inviteText': "Next, you can invite another parent, a grandparent or a caregiver. They'll get their own login.",
  'setup.needNames': 'Please add a family name and your name.',

  'invite.title': 'Invite someone to help?',
  'invite.sub': 'Invited people get their own login and only see what you choose. You can also do this later from Family.',
  'invite.button': 'Invite',
  'invite.ready': 'Invite ready',
  'invite.shareAgain': 'Share again',
  'invite.someoneNew': 'Invite someone new',
  'invite.finish': 'Go to my family plan',
  'invite.nobody': 'No other adults yet. You can invite someone new.',

  'person.addTitle': 'Add a person',
  'person.addSub': 'A profile is enough for kids. You can invite adults to use Daymate too.',
  'person.name': 'Name',
  'person.namePlaceholder': 'For example: Emma',
  'person.who': 'Who are they?',
  'person.add': 'Add to family',
  'person.needName': 'Please enter a name.',

  'inviteSheet.titleNew': 'Invite someone',
  'inviteSheet.title': 'Invite {name}',
  'inviteSheet.see': 'What can they see?',
  'inviteSheet.contact': 'Phone or email',
  'inviteSheet.create': 'Create invite',
  'inviteSheet.readyTitle': 'Invite ready for {name}',
  'inviteSheet.readyText': 'Send them this code. They open Daymate, tap "I already have an account" and type it in.',
  'inviteSheet.text': 'Send as a text message',
  'inviteSheet.email': 'Send by email',
  'inviteSheet.copy': 'Copy invite',
  'inviteSheet.copied': 'Invite copied',
  'inviteSheet.message': 'Join our family on Daymate! Open {link} and enter the family code {code}.',
  'inviteSheet.subject': 'Join our family on Daymate',
  'inviteSheet.localNote': 'Preview mode: this code starts working once Daymate runs with its server.',

  'today.greeting.morning': 'Good morning, {name}!',
  'today.greeting.afternoon': 'Good afternoon, {name}!',
  'today.greeting.evening': 'Good evening, {name}!',
  'today.sub': "Here's your family's day.",
  'today.checkinMorning': 'Morning check-in',
  'today.checkinEvening': 'Evening check-in',
  'today.listen': 'Listen',
  'today.stop': 'Stop',
  'today.checkinWhen': 'Your check-in time is {time}.',
  'today.change': 'Change',
  'today.schedule': 'Today',
  'today.count.one': 'One thing planned',
  'today.count.other': '{n} things planned',
  'today.next': 'Next',
  'today.now': 'Now',
  'today.past': 'Done',
  'today.showMore': 'Show {n} more',
  'today.showLess': 'Show less',
  'today.emptySchedule': 'Nothing on the calendar today. Enjoy the breathing room.',
  'today.dontForget': "Don't forget",
  'today.allDone': 'All caught up. Nice work.',
  'today.addSomething': 'Add something',
  'today.speak': 'Speak it', 'today.speakHint': 'Say it out loud',
  'today.type': 'Type it', 'today.typeHint': 'A quick note',
  'today.photo': 'Picture', 'today.photoHint': 'A flyer or card',
  'today.firstTitle': 'Your family plan is ready',
  'today.firstText': 'Tell Daymate about the first thing coming up: a practice, an appointment, a pickup, anything.',
  'today.from': 'From {day}',

  'checkin.today.zero': 'Nothing is scheduled today.',
  'checkin.today.one': 'Your family has one thing scheduled today.',
  'checkin.today.other': 'Your family has {n} things scheduled today.',
  'checkin.tomorrow.zero': 'Nothing is scheduled tomorrow.',
  'checkin.tomorrow.one': 'Tomorrow your family has one thing scheduled.',
  'checkin.tomorrow.other': 'Tomorrow your family has {n} things scheduled.',
  'checkin.event': '{title} is at {time}.',
  'checkin.eventLabel': '{title}: {time}.',
  'checkin.eventAnytime': '{title} is on the calendar.',
  'checkin.pickup': '{name} is taking care of “{title}” at {time}.',
  'checkin.pickupLabel': '{name} is taking care of “{title}” ({time}).',
  'checkin.remember': 'Remember: {title}.',
  'checkin.task': 'Still to do: {title}.',

  'add.title': 'Add something',
  'add.sub': "Tell Daymate what's happening. You'll check the details before anything is saved.",
  'add.speakTitle': 'Speak it', 'add.speakEx': '“Soccer practice is Tuesday at 4:30.”',
  'add.photoTitle': 'Take a picture', 'add.photoEx': 'A school flyer or an appointment card',
  'add.typeTitle': 'Type it', 'add.typeEx': '“Pick up medicine Thursday after work.”',
  'add.allWays': 'All ways to add',

  'speak.title': 'Speak it',
  'speak.tap': 'Tap the microphone and say what is happening.',
  'speak.listening': "I'm listening…",
  'speak.start': 'Start talking',
  'speak.stop': 'Done talking',
  'speak.trySaying': 'For example',
  'speak.unsupported': "This browser can't listen yet. Tap the box below and use your keyboard's microphone button instead.",
  'speak.denied': 'Daymate needs permission to use the microphone. You can type it instead.',
  'speak.nothing': "I didn't hear anything. Try again, a little closer to the phone.",
  'speak.failed': "Listening didn't work this time. Try again, or type it.",

  'type.title': 'Type it',
  'type.label': 'What do you want to remember?',
  'type.placeholder': 'For example: Emma has a dentist appointment next Friday at 3',
  'type.submit': 'Continue',
  'type.examples': 'Or try one of these',
  'type.empty': 'Type something first.',

  'photo.title': 'Take a picture',
  'photo.hint': 'Hold the phone over the paper so all the words fit.',
  'photo.take': 'Take a picture',
  'photo.choose': 'Choose a photo',
  'photo.sample': 'Try a sample flyer',
  'photo.reading': 'Reading your picture…',
  'photo.none': "I couldn't find any plans in this picture. Try another photo, or type it instead.",
  'photo.failed': "I couldn't read that picture. Try again, or type it instead.",
  'photo.sampleNote': "Preview mode: Daymate's photo reader isn't connected, so this shows how it reads a sample school flyer.",
  'photo.found.one': 'I found one thing on this picture.',
  'photo.found.other': 'I found {n} things on this picture.',
  'photo.review': 'Review',
  'photo.added': 'Added',

  'thinking': 'Understanding…',
  'nothingFound': "I couldn't find a plan in that. Try saying what, when and who.",

  'confirm.title': 'I found this information. Is everything correct?',
  'confirm.yes': 'Yes, add it',
  'confirm.change': 'Change something',
  'confirm.check': 'Please check',
  'confirm.youSaid': 'You said “{text}”',
  'confirm.fromPhoto': 'From the picture: “{text}”',
  'confirm.guessTime': 'No AM or PM was said, so this is a guess.',
  'confirm.heard': 'What I heard: “{text}”',
  'confirm.progress': '{n} of {total}',

  'field.what': 'What', 'field.kind': 'Type', 'field.when': 'When', 'field.date': 'Day', 'field.time': 'Time',
  'field.endTime': 'Until', 'field.timeLabel': 'Or part of the day', 'field.where': 'Where',
  'field.for': "Who it's for", 'field.responsible': "Who's taking care of it", 'field.remind': 'Reminder',
  'field.notes': 'Notes', 'field.more': 'More details',
  'value.notGiven': 'Not given', 'value.nobody': 'Nobody yet', 'value.noDate': 'No date',
  'value.noTime': 'No set time', 'value.everyone': 'Everyone', 'value.none': '—',

  'q.date': 'Which day is “{title}”?',
  'q.dateTodo': 'When does “{title}” need to happen?',
  'q.time': 'What time is “{title}”?',
  'q.for': 'Who is “{title}” for?',
  'q.responsible': 'Who will take care of “{title}”?',
  'q.pickDate': 'Pick a date',
  'q.useDate': 'Use this date',
  'q.useTime': 'Use this time',
  'q.noDate': 'No date',
  'q.noTime': 'No set time',
  'q.partOfDay': 'Or roughly',
  'q.me': '{name} (me)',
  'q.nobody': 'Nobody in particular',
  'q.everyone': 'Everyone',
  'q.or': 'or',
  'q.soFar': 'So far:',

  'done.title': 'Added to your family plan',
  'done.another': 'Add something else',
  'done.seeToday': 'See Today',
  'done.seeReminders': 'See Reminders',
  'done.seeFamily': 'See the family schedule',

  'form.title': 'Change the details',
  'form.save': 'Save changes',
  'form.needTitle': 'Please say what it is.',
  'form.needDate': 'Please choose a day.',
  'form.titlePlaceholder': 'What is happening?',
  'form.wherePlaceholder': 'Address or place',

  'family.title': 'Your family at a glance.',
  'family.sub': 'Tap a name to see their plans.',
  'family.prevWeek': 'Previous week',
  'family.nextWeek': 'Next week',
  'family.dayHeading': 'Plans for {day}',
  'family.nothing': 'Nothing planned',
  'family.seeAll': "See {name}'s plans",
  'family.addPerson': 'Add a person',
  'family.invite': 'Invite someone',
  'family.takingCare': '{name} is taking care of it',
  'family.pickingUp': 'Picking up {names}',
  'family.with': 'With {name}',

  'person.comingUp': 'Coming up',
  'person.reminders': 'Things to remember',
  'person.nothingComing': 'Nothing in the next two weeks.',
  'person.nothingToRemember': 'Nothing to remember right now.',
  'person.canSee': 'Can see: {access}',
  'person.notJoined': 'Invited, not joined yet',
  'person.joined': 'Uses Daymate',
  'person.profileOnly': 'Profile only',
  'person.manager': 'Manages the family',
  'person.invite': 'Invite to Daymate',
  'person.shareInvite': 'Share their invite',
  'person.changeAccess': 'Change what they can see',
  'person.remove': 'Remove from family',
  'person.removeConfirm': 'Remove {name} from your family? Their plans stay, but they can no longer sign in.',
  'person.removeYes': 'Yes, remove',
  'person.removed': '{name} was removed',
  'person.accessSaved': 'Saved',
  'person.notFound': "This person isn't in your family anymore.",

  'reminders.title': 'Things to remember.',
  'reminders.sub': 'Tap the circle when something is done.',
  'reminders.everyone': 'Everyone',
  'reminders.mine': 'Just mine',
  'reminders.add': 'Add a reminder',
  'reminders.late': 'Still to do',
  'reminders.today': 'Today',
  'reminders.tomorrow': 'Tomorrow',
  'reminders.later': 'Coming up',
  'reminders.anytime': 'Anytime',
  'reminders.done': 'Done',
  'reminders.empty': 'Nothing to remember right now.',
  'reminders.markDone': 'Mark “{title}” as done',
  'reminders.markNotDone': 'Mark “{title}” as not done',
  'reminders.doneBy': 'Done by {name}',
  'reminders.forWho': 'For {names}',

  'item.markDone': 'Mark as done',
  'item.markNotDone': 'Not done yet',
  'item.change': 'Change',
  'item.delete': 'Delete',
  'item.deleteConfirm': 'Delete “{title}”?',
  'item.deleteYes': 'Yes, delete it',
  'item.keep': 'Keep it',
  'item.deleted': 'Deleted',
  'item.saved': 'Saved',
  'item.added': 'Added',
  'item.doneToast': 'Nice. Marked as done.',
  'item.undo': 'Undo',
  'item.doneBy': 'Done by {name}',
  'item.gone': 'This was removed.',

  'you.title': 'You and this device',
  'you.language': 'Language',
  'you.textSize': 'Text size',
  'you.text.regular': 'Regular',
  'you.text.large': 'Large',
  'you.text.larger': 'Largest',
  'you.checkin': 'Daily check-in time',
  'you.checkinHelp': 'Daymate shows a short summary of the day at this time.',
  'you.familyName': 'Family name',
  'you.privacy': 'Privacy',
  'you.privacyText': "Your family's plans are never used for ads. You can take your information with you or delete it anytime.",
  'you.export': "Download our family's information",
  'you.delete': "Delete our family's information",
  'you.deleteConfirm': "This permanently deletes your family, everyone's plans and all invites. It cannot be undone.",
  'you.deleteYes': 'Yes, delete everything',
  'you.deleted': "Your family's information was deleted.",
  'you.device': 'Use Daymate on another device',
  'you.deviceHelp': 'Enter this code on your other phone, tablet or computer.',
  'you.signOut': 'Sign out',
  'you.startOver': 'Start over on this device',
  'you.startOverConfirm': 'This clears the family saved on this device.',
  'you.startOverYes': 'Yes, start over',
  'you.modeLocal': 'Preview mode: everything is saved only on this device.',
  'you.modeServer': 'Connected to the Daymate server.',
  'you.aiOn': 'AI reader is on.',
  'you.aiOff': 'AI reader is off.',
  'you.saved': 'Saved',
  'you.managersOnly': 'Only parents can change this.',

  'offline.title': "You're offline",
  'offline.text': "Daymate can't reach your family's plan right now. Check your connection and try again.",

  'error.generic': 'Something went wrong. Please try again.',
  'error.offline': "You're offline. Check your connection and try again.",
  'error.signedOut': 'You were signed out. Please sign in again.',
  'error.notAllowed': "You don't have permission to change that.",
  'error.busy': 'Daymate is busy. Try again in a moment.',
};

const es = {
  appName: 'Daymate',
  tagline: 'Una familia. Un plan compartido.',
  back: 'Atrás', close: 'Cerrar', cancel: 'Cancelar', save: 'Guardar', continue: 'Continuar', done: 'Listo',
  optional: 'opcional', you: 'tú', loading: 'Un momento…', retry: 'Intentar de nuevo',

  'nav.today': 'Hoy', 'nav.family': 'Familia', 'nav.reminders': 'Recordatorios', 'nav.add': 'Añadir',
  'nav.addSomething': 'Añadir algo', 'nav.main': 'Principal', 'nav.settings': 'Tú y ajustes',

  'kind.appointment': 'Cita', 'kind.event': 'Evento', 'kind.task': 'Por hacer',
  'kind.reminder': 'Para recordar', 'kind.pickup': 'Recogida',

  'role.parent': 'Madre o padre', 'role.child': 'Hijo o hija', 'role.grandparent': 'Abuelo o abuela',
  'role.caregiver': 'Cuidador', 'role.other': 'Otra persona',

  'access.everything': 'Todo',
  'access.everything.desc': 'Ve y cambia todo el plan familiar. Ideal para madres y padres.',
  'access.helper': 'Recogidas y sus propias tareas',
  'access.helper.desc': 'Ve las recogidas y todo en lo que participa. Ideal para abuelos y niñeras.',
  'access.own': 'Solo sus propios planes',
  'access.own.desc': 'Ve solo sus propias actividades. Ideal para niños.',

  'timeLabel.morning': 'Por la mañana', 'timeLabel.afternoon': 'Por la tarde', 'timeLabel.evening': 'Al anochecer',
  'timeLabel.tonight': 'Esta noche', 'timeLabel.beforeSchool': 'Antes del colegio', 'timeLabel.afterSchool': 'Después del colegio',
  'timeLabel.beforeWork': 'Antes del trabajo', 'timeLabel.afterWork': 'Después del trabajo', 'timeLabel.lunch': 'A la hora de comer',
  'timeLabel.dinner': 'A la hora de cenar', 'timeLabel.bedtime': 'A la hora de dormir',

  'remind.none': 'Sin aviso', 'remind.atTime': 'A la hora', 'remind.before30': '30 minutos antes',
  'remind.morningOf': 'Esa mañana', 'remind.dayBefore': 'El día anterior',

  'repeat.none': 'No se repite', 'repeat.daily': 'Cada día', 'repeat.weekdays': 'Entre semana (lun–vie)',
  'repeat.weekly': 'Cada semana', 'repeat.weeklyOn': 'Cada {day}', 'repeat.from': '{repeat}, desde el {date}',
  'repeat.until': 'hasta el {date}', 'field.repeat': 'Se repite', 'field.repeatUntil': 'Hasta <span class="muted">(opcional)</span>',
  'item.deleteSeries': '«{title}» se repite. ¿Borrar solo este día o todas las veces?',
  'item.deleteOne': 'Solo este día', 'item.deleteAll': 'Todas las veces',

  'push.title': 'Recordatorios en este dispositivo',
  'push.help': 'Daymate envía el resumen diario y los recordatorios que te corresponden a este dispositivo.',
  'push.on': 'Activar recordatorios', 'push.off': 'Desactivar recordatorios',
  'push.active': 'Los recordatorios están activados en este dispositivo.',
  'push.test': 'Enviar una prueba', 'push.testSent': 'Enviado. Mira tus notificaciones.',
  'push.denied': 'Las notificaciones de Daymate están bloqueadas en este navegador. Permítelas en los ajustes del navegador y vuelve a intentarlo.',
  'push.ios': 'En iPhone o iPad, primero añade Daymate a la pantalla de inicio (Compartir y luego «Añadir a pantalla de inicio») y ábrelo desde ahí.',
  'push.unsupported': 'Este navegador no puede mostrar recordatorios.',
  'push.local': 'Los recordatorios necesitan el servidor de Daymate, que no está conectado en esta vista previa.',
  'push.serverOff': 'Los recordatorios están desactivados en este servidor.',
  'push.failed': 'No se pudieron activar los recordatorios. Inténtalo de nuevo.',
  'today.pushTitle': '¿Quieres un aviso?',
  'today.pushText': 'Daymate puede enviar el resumen de la mañana y tus recordatorios a este dispositivo.',
  'today.pushLater': 'Ahora no',

  'feed.title': 'Verlo en tu app de calendario',
  'feed.help': 'Añade este enlace privado a Apple Calendar, Google Calendar u Outlook como calendario suscrito. Muestra lo que puedes ver y se actualiza solo.',
  'feed.create': 'Crear mi enlace de calendario', 'feed.copy': 'Copiar enlace', 'feed.copied': 'Enlace copiado',
  'feed.apple': 'Añadir a Apple Calendar', 'feed.new': 'Crear un enlace nuevo',
  'feed.google': 'Google Calendar: Otros calendarios → + → Desde URL, y pega el enlace.',
  'feed.local': 'Los enlaces de calendario necesitan el servidor de Daymate.',

  'day.today': 'Hoy', 'day.tomorrow': 'Mañana', 'day.yesterday': 'Ayer',
  'time.anytime': 'Cualquier hora',

  'welcome.title': 'Te damos la bienvenida a Daymate.',
  'welcome.sub': 'Hagamos que recordarlo todo sea un poco más fácil.',
  'welcome.start': 'Empezar',
  'welcome.haveAccount': 'Ya tengo una cuenta',
  'welcome.sample': '¿Solo mirando? Explora una familia de ejemplo',
  'welcome.language': 'Idioma',
  'welcome.art': 'Una familia de cuatro personas juntas bajo un sol cálido, junto a una lista compartida.',

  'signin.title': 'Hola de nuevo',
  'signin.sub': 'Escribe el código familiar de tu invitación. Se parece a K7QP-2M4X.',
  'signin.label': 'Código familiar',
  'signin.submit': 'Abrir mi familia',
  'signin.help': '¿No tienes código? Pide a quien creó tu familia que te envíe una invitación.',
  'signin.notFound': 'Ese código no funcionó. Revisa las letras y vuelve a intentarlo.',
  'signin.expired': 'Ese código ha caducado. Pide a tu familia uno nuevo.',
  'signin.tooMany': 'Demasiados intentos. Espera unos minutos.',
  'signin.local': 'Para entrar hace falta el servidor de Daymate, que no está conectado en esta vista previa. Puedes explorar la familia de ejemplo.',
  'signin.joining': 'Abriendo tu familia…',
  'signin.switch': 'Has iniciado sesión como {name}. ¿Cambiar a la familia de esta invitación?',
  'signin.switchYes': 'Sí, cambiar',

  'setup.step': 'Paso {n} de 2',
  'setup.title': '¿Quién forma parte de tu familia?',
  'setup.sub': 'Añade a las personas con las que te organizas. Puedes cambiarlo cuando quieras.',
  'setup.familyName': 'Nombre de la familia',
  'setup.familyNamePlaceholder': 'Por ejemplo: Familia García',
  'setup.yourName': 'Tu nombre',
  'setup.yourNamePlaceholder': 'Tu nombre',
  'setup.youAre': 'Eres',
  'setup.people': 'Personas en tu casa',
  'setup.addPerson': 'Añadir a alguien',
  'setup.remove': 'Quitar a {name}',
  'setup.noPeople': 'Añade a tus hijos, tu pareja o cualquier persona con la que te organizas.',
  'setup.inviteTitle': '¿Compartir la carga?',
  'setup.inviteText': 'Después podrás invitar a otra madre o padre, a un abuelo o a un cuidador. Tendrán su propia cuenta.',
  'setup.needNames': 'Añade el nombre de la familia y tu nombre.',

  'invite.title': '¿Invitar a alguien a ayudar?',
  'invite.sub': 'Las personas invitadas tienen su propia cuenta y solo ven lo que tú eliges. También puedes hacerlo luego desde Familia.',
  'invite.button': 'Invitar',
  'invite.ready': 'Invitación lista',
  'invite.shareAgain': 'Compartir de nuevo',
  'invite.someoneNew': 'Invitar a alguien nuevo',
  'invite.finish': 'Ir a mi plan familiar',
  'invite.nobody': 'Aún no hay otros adultos. Puedes invitar a alguien nuevo.',

  'person.addTitle': 'Añadir a alguien',
  'person.addSub': 'Para los niños basta con un perfil. A los adultos también puedes invitarlos a usar Daymate.',
  'person.name': 'Nombre',
  'person.namePlaceholder': 'Por ejemplo: Emma',
  'person.who': '¿Quién es?',
  'person.add': 'Añadir a la familia',
  'person.needName': 'Escribe un nombre.',

  'inviteSheet.titleNew': 'Invitar a alguien',
  'inviteSheet.title': 'Invitar a {name}',
  'inviteSheet.see': '¿Qué puede ver?',
  'inviteSheet.contact': 'Teléfono o correo',
  'inviteSheet.create': 'Crear invitación',
  'inviteSheet.readyTitle': 'Invitación lista para {name}',
  'inviteSheet.readyText': 'Envíale este código. Abre Daymate, toca «Ya tengo una cuenta» y lo escribe.',
  'inviteSheet.text': 'Enviar por mensaje',
  'inviteSheet.email': 'Enviar por correo',
  'inviteSheet.copy': 'Copiar invitación',
  'inviteSheet.copied': 'Invitación copiada',
  'inviteSheet.message': '¡Únete a nuestra familia en Daymate! Abre {link} y escribe el código familiar {code}.',
  'inviteSheet.subject': 'Únete a nuestra familia en Daymate',
  'inviteSheet.localNote': 'Vista previa: este código funcionará cuando Daymate use su servidor.',

  'today.greeting.morning': '¡Buenos días, {name}!',
  'today.greeting.afternoon': '¡Buenas tardes, {name}!',
  'today.greeting.evening': '¡Buenas noches, {name}!',
  'today.sub': 'Este es el día de tu familia.',
  'today.checkinMorning': 'Resumen de la mañana',
  'today.checkinEvening': 'Resumen de la noche',
  'today.listen': 'Escuchar',
  'today.stop': 'Parar',
  'today.checkinWhen': 'Tu resumen diario es a las {time}.',
  'today.change': 'Cambiar',
  'today.schedule': 'Hoy',
  'today.count.one': 'Una cosa planeada',
  'today.count.other': '{n} cosas planeadas',
  'today.next': 'Siguiente',
  'today.now': 'Ahora',
  'today.past': 'Hecho',
  'today.showMore': 'Ver {n} más',
  'today.showLess': 'Ver menos',
  'today.emptySchedule': 'Nada en el calendario hoy. Disfruta del respiro.',
  'today.dontForget': 'No lo olvides',
  'today.allDone': 'Todo al día. ¡Bien hecho!',
  'today.addSomething': 'Añadir algo',
  'today.speak': 'Dilo', 'today.speakHint': 'En voz alta',
  'today.type': 'Escríbelo', 'today.typeHint': 'Una nota rápida',
  'today.photo': 'Foto', 'today.photoHint': 'Un folleto o tarjeta',
  'today.firstTitle': 'Tu plan familiar está listo',
  'today.firstText': 'Cuéntale a Daymate lo primero que viene: un entrenamiento, una cita, una recogida, lo que sea.',
  'today.from': 'Desde {day}',

  'checkin.today.zero': 'No hay nada programado hoy.',
  'checkin.today.one': 'Tu familia tiene una cosa programada hoy.',
  'checkin.today.other': 'Tu familia tiene {n} cosas programadas hoy.',
  'checkin.tomorrow.zero': 'No hay nada programado mañana.',
  'checkin.tomorrow.one': 'Mañana tu familia tiene una cosa programada.',
  'checkin.tomorrow.other': 'Mañana tu familia tiene {n} cosas programadas.',
  'checkin.event': '{title} es a las {time}.',
  'checkin.eventLabel': '{title}: {time}.',
  'checkin.eventAnytime': '{title} está en el calendario.',
  'checkin.pickup': '{name} se encarga de «{title}» a las {time}.',
  'checkin.pickupLabel': '{name} se encarga de «{title}» ({time}).',
  'checkin.remember': 'Recuerda: {title}.',
  'checkin.task': 'Pendiente: {title}.',

  'add.title': 'Añadir algo',
  'add.sub': 'Cuéntale a Daymate qué pasa. Revisarás los detalles antes de guardar nada.',
  'add.speakTitle': 'Dilo', 'add.speakEx': '«Fútbol el martes a las 4:30.»',
  'add.photoTitle': 'Haz una foto', 'add.photoEx': 'Un folleto del colegio o una tarjeta de cita',
  'add.typeTitle': 'Escríbelo', 'add.typeEx': '«Recoger la medicina el jueves después del trabajo.»',
  'add.allWays': 'Todas las formas de añadir',

  'speak.title': 'Dilo',
  'speak.tap': 'Toca el micrófono y di qué pasa.',
  'speak.listening': 'Te escucho…',
  'speak.start': 'Empezar a hablar',
  'speak.stop': 'Ya terminé',
  'speak.trySaying': 'Por ejemplo',
  'speak.unsupported': 'Este navegador aún no puede escuchar. Toca el cuadro de abajo y usa el micrófono de tu teclado.',
  'speak.denied': 'Daymate necesita permiso para usar el micrófono. También puedes escribirlo.',
  'speak.nothing': 'No oí nada. Inténtalo de nuevo, un poco más cerca del teléfono.',
  'speak.failed': 'No pude escuchar esta vez. Inténtalo de nuevo o escríbelo.',

  'type.title': 'Escríbelo',
  'type.label': '¿Qué quieres recordar?',
  'type.placeholder': 'Por ejemplo: Emma has a dentist appointment next Friday at 3',
  'type.submit': 'Continuar',
  'type.examples': 'O prueba uno de estos',
  'type.empty': 'Escribe algo primero.',

  'photo.title': 'Haz una foto',
  'photo.hint': 'Sostén el teléfono sobre el papel para que quepan todas las palabras.',
  'photo.take': 'Hacer una foto',
  'photo.choose': 'Elegir una foto',
  'photo.sample': 'Probar con un folleto de ejemplo',
  'photo.reading': 'Leyendo tu foto…',
  'photo.none': 'No encontré planes en esta foto. Prueba con otra o escríbelo.',
  'photo.failed': 'No pude leer esa foto. Inténtalo de nuevo o escríbelo.',
  'photo.sampleNote': 'Vista previa: el lector de fotos de Daymate no está conectado, así que esto muestra cómo lee un folleto escolar de ejemplo.',
  'photo.found.one': 'Encontré una cosa en esta foto.',
  'photo.found.other': 'Encontré {n} cosas en esta foto.',
  'photo.review': 'Revisar',
  'photo.added': 'Añadido',

  'thinking': 'Entendiendo…',
  'nothingFound': 'No encontré un plan ahí. Prueba a decir qué, cuándo y quién.',

  'confirm.title': 'Encontré esta información. ¿Está todo bien?',
  'confirm.yes': 'Sí, añadir',
  'confirm.change': 'Cambiar algo',
  'confirm.check': 'Revisa esto',
  'confirm.youSaid': 'Dijiste «{text}»',
  'confirm.fromPhoto': 'En la foto: «{text}»',
  'confirm.guessTime': 'No se dijo si es mañana o tarde, así que es una suposición.',
  'confirm.heard': 'Lo que entendí: «{text}»',
  'confirm.progress': '{n} de {total}',

  'field.what': 'Qué', 'field.kind': 'Tipo', 'field.when': 'Cuándo', 'field.date': 'Día', 'field.time': 'Hora',
  'field.endTime': 'Hasta', 'field.timeLabel': 'O momento del día', 'field.where': 'Dónde',
  'field.for': 'Para quién', 'field.responsible': 'Quién se encarga', 'field.remind': 'Aviso',
  'field.notes': 'Notas', 'field.more': 'Más detalles',
  'value.notGiven': 'Sin indicar', 'value.nobody': 'Nadie todavía', 'value.noDate': 'Sin fecha',
  'value.noTime': 'Sin hora fija', 'value.everyone': 'Todos', 'value.none': '—',

  'q.date': '¿Qué día es «{title}»?',
  'q.dateTodo': '¿Cuándo hay que hacer «{title}»?',
  'q.time': '¿A qué hora es «{title}»?',
  'q.for': '¿Para quién es «{title}»?',
  'q.responsible': '¿Quién se encargará de «{title}»?',
  'q.pickDate': 'Elegir una fecha',
  'q.useDate': 'Usar esta fecha',
  'q.useTime': 'Usar esta hora',
  'q.noDate': 'Sin fecha',
  'q.noTime': 'Sin hora fija',
  'q.partOfDay': 'O más o menos',
  'q.me': '{name} (yo)',
  'q.nobody': 'Nadie en particular',
  'q.everyone': 'Todos',
  'q.or': 'o',
  'q.soFar': 'Hasta ahora:',

  'done.title': 'Añadido a tu plan familiar',
  'done.another': 'Añadir otra cosa',
  'done.seeToday': 'Ver Hoy',
  'done.seeReminders': 'Ver Recordatorios',
  'done.seeFamily': 'Ver el calendario familiar',

  'form.title': 'Cambiar los detalles',
  'form.save': 'Guardar cambios',
  'form.needTitle': 'Di qué es.',
  'form.needDate': 'Elige un día.',
  'form.titlePlaceholder': '¿Qué pasa?',
  'form.wherePlaceholder': 'Dirección o lugar',

  'family.title': 'Tu familia de un vistazo.',
  'family.sub': 'Toca un nombre para ver sus planes.',
  'family.prevWeek': 'Semana anterior',
  'family.nextWeek': 'Semana siguiente',
  'family.dayHeading': 'Planes para {day}',
  'family.nothing': 'Nada planeado',
  'family.seeAll': 'Ver los planes de {name}',
  'family.addPerson': 'Añadir a alguien',
  'family.invite': 'Invitar a alguien',
  'family.takingCare': '{name} se encarga',
  'family.pickingUp': 'Recoge a {names}',
  'family.with': 'Con {name}',

  'person.comingUp': 'Próximamente',
  'person.reminders': 'Cosas para recordar',
  'person.nothingComing': 'Nada en las próximas dos semanas.',
  'person.nothingToRemember': 'Nada que recordar por ahora.',
  'person.canSee': 'Puede ver: {access}',
  'person.notJoined': 'Invitado, aún no se ha unido',
  'person.joined': 'Usa Daymate',
  'person.profileOnly': 'Solo perfil',
  'person.manager': 'Administra la familia',
  'person.invite': 'Invitar a Daymate',
  'person.shareInvite': 'Compartir su invitación',
  'person.changeAccess': 'Cambiar lo que puede ver',
  'person.remove': 'Quitar de la familia',
  'person.removeConfirm': '¿Quitar a {name} de tu familia? Sus planes se quedan, pero ya no podrá entrar.',
  'person.removeYes': 'Sí, quitar',
  'person.removed': 'Se quitó a {name}',
  'person.accessSaved': 'Guardado',
  'person.notFound': 'Esta persona ya no está en tu familia.',

  'reminders.title': 'Cosas para recordar.',
  'reminders.sub': 'Toca el círculo cuando algo esté hecho.',
  'reminders.everyone': 'Todos',
  'reminders.mine': 'Solo lo mío',
  'reminders.add': 'Añadir un recordatorio',
  'reminders.late': 'Pendiente',
  'reminders.today': 'Hoy',
  'reminders.tomorrow': 'Mañana',
  'reminders.later': 'Próximamente',
  'reminders.anytime': 'Cuando sea',
  'reminders.done': 'Hecho',
  'reminders.empty': 'Nada que recordar por ahora.',
  'reminders.markDone': 'Marcar «{title}» como hecho',
  'reminders.markNotDone': 'Marcar «{title}» como no hecho',
  'reminders.doneBy': 'Hecho por {name}',
  'reminders.forWho': 'Para {names}',

  'item.markDone': 'Marcar como hecho',
  'item.markNotDone': 'Aún no está hecho',
  'item.change': 'Cambiar',
  'item.delete': 'Borrar',
  'item.deleteConfirm': '¿Borrar «{title}»?',
  'item.deleteYes': 'Sí, borrar',
  'item.keep': 'Conservar',
  'item.deleted': 'Borrado',
  'item.saved': 'Guardado',
  'item.added': 'Añadido',
  'item.doneToast': '¡Bien! Marcado como hecho.',
  'item.undo': 'Deshacer',
  'item.doneBy': 'Hecho por {name}',
  'item.gone': 'Esto se eliminó.',

  'you.title': 'Tú y este dispositivo',
  'you.language': 'Idioma',
  'you.textSize': 'Tamaño del texto',
  'you.text.regular': 'Normal',
  'you.text.large': 'Grande',
  'you.text.larger': 'Muy grande',
  'you.checkin': 'Hora del resumen diario',
  'you.checkinHelp': 'Daymate muestra un breve resumen del día a esta hora.',
  'you.familyName': 'Nombre de la familia',
  'you.privacy': 'Privacidad',
  'you.privacyText': 'Los planes de tu familia nunca se usan para publicidad. Puedes llevarte tu información o borrarla cuando quieras.',
  'you.export': 'Descargar la información de nuestra familia',
  'you.delete': 'Borrar la información de nuestra familia',
  'you.deleteConfirm': 'Esto borra para siempre tu familia, los planes de todos y todas las invitaciones. No se puede deshacer.',
  'you.deleteYes': 'Sí, borrar todo',
  'you.deleted': 'Se borró la información de tu familia.',
  'you.device': 'Usar Daymate en otro dispositivo',
  'you.deviceHelp': 'Escribe este código en tu otro teléfono, tableta u ordenador.',
  'you.signOut': 'Cerrar sesión',
  'you.startOver': 'Empezar de nuevo en este dispositivo',
  'you.startOverConfirm': 'Esto borra la familia guardada en este dispositivo.',
  'you.startOverYes': 'Sí, empezar de nuevo',
  'you.modeLocal': 'Vista previa: todo se guarda solo en este dispositivo.',
  'you.modeServer': 'Conectado al servidor de Daymate.',
  'you.aiOn': 'El lector con IA está activado.',
  'you.aiOff': 'El lector con IA está desactivado.',
  'you.saved': 'Guardado',
  'you.managersOnly': 'Solo las madres y padres pueden cambiar esto.',

  'offline.title': 'Sin conexión',
  'offline.text': 'Daymate no puede llegar al plan de tu familia ahora. Revisa tu conexión y vuelve a intentarlo.',

  'error.generic': 'Algo salió mal. Inténtalo de nuevo.',
  'error.offline': 'Sin conexión. Revisa tu conexión y vuelve a intentarlo.',
  'error.signedOut': 'Se cerró tu sesión. Vuelve a entrar.',
  'error.notAllowed': 'No tienes permiso para cambiar eso.',
  'error.busy': 'Daymate está ocupado. Inténtalo en un momento.',
};

const DICTIONARIES = { en, es };
const RTL = new Set(['ar', 'he', 'fa', 'ur']);

export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
];

let current = 'en';
let region = 'en-US';

export function initI18n(preferred) {
  const browser = (navigator.languages && navigator.languages[0]) || navigator.language || 'en-US';
  const wanted = preferred || browser.slice(0, 2).toLowerCase();
  setLanguage(DICTIONARIES[wanted] ? wanted : 'en');
}

export function setLanguage(code) {
  current = DICTIONARIES[code] ? code : 'en';
  // Keep the browser's region when it matches the language (en-GB keeps 24-hour time).
  const browser = navigator.language || '';
  region = browser.toLowerCase().startsWith(current) ? browser : current === 'es' ? 'es-ES' : 'en-US';
  document.documentElement.lang = current;
  document.documentElement.dir = dir();
}

export const lang = () => current;
export const locale = () => region;
export const dir = () => (RTL.has(current) ? 'rtl' : 'ltr');

export function t(key, vars) {
  const text = DICTIONARIES[current][key] ?? en[key] ?? key;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, name) => (vars[name] ?? m));
}

/** t() for counts: looks up key.zero / key.one / key.other. */
export function tn(key, n, vars = {}) {
  if (n === 0 && (DICTIONARIES[current][`${key}.zero`] || en[`${key}.zero`])) return t(`${key}.zero`, { n, ...vars });
  const form = new Intl.PluralRules(region).select(n) === 'one' ? 'one' : 'other';
  return t(`${key}.${form}`, { n, ...vars });
}

const formatters = new Map();
function formatter(options) {
  const k = region + JSON.stringify(options);
  if (!formatters.has(k)) formatters.set(k, new Intl.DateTimeFormat(region, options));
  return formatters.get(k);
}

const DATE_STYLES = {
  long: { weekday: 'long', month: 'long', day: 'numeric' },
  medium: { weekday: 'short', month: 'short', day: 'numeric' },
  short: { month: 'short', day: 'numeric' },
  weekday: { weekday: 'long' },
  weekdayShort: { weekday: 'short' },
};

export function fmtDate(iso, style = 'long') {
  return formatter(DATE_STYLES[style] || DATE_STYLES.long).format(fromISODate(iso));
}

export function fmtTime(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return formatter({ hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, h, m));
}

/** "Today", "Tomorrow", "Yesterday", "Friday" (this week) or "Fri, Nov 20". */
export function relativeDay(iso, today, { long = false } = {}) {
  const diff = daysBetween(today, iso);
  if (diff === 0) return t('day.today');
  if (diff === 1) return t('day.tomorrow');
  if (diff === -1) return t('day.yesterday');
  if (diff > 1 && diff < 7) return fmtDate(iso, 'weekday');
  return fmtDate(iso, long ? 'long' : 'medium');
}

/** First day of the week for the region: 0 = Sunday, 1 = Monday. */
export function firstDayOfWeek() {
  try {
    const loc = new Intl.Locale(region);
    const info = typeof loc.getWeekInfo === 'function' ? loc.getWeekInfo() : loc.weekInfo;
    if (info && info.firstDay) return info.firstDay % 7;
  } catch {
    // Older browsers: fall through to a sensible default.
  }
  return /-(US|CA|MX|BR|JP|PH|IL)$/i.test(region) || region === 'en' ? 0 : 1;
}

export function capitalize(s) {
  return s ? s[0].toLocaleUpperCase(region) + s.slice(1) : s;
}
