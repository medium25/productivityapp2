// Which greeting fits the hour of the day (translation keys under «mobile»).
export function greetingKey(hour) {
  if (hour < 5) return 'mobile.greetNight'
  if (hour < 12) return 'mobile.greetMorning'
  if (hour < 18) return 'mobile.greetDay'
  return 'mobile.greetEvening'
}
