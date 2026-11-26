import { spriteInfo } from '../src/core/spriteInfo'
const names = ['signal_entrance_left','signal_entrance_right','signal_exit_main_left','signal_exit_main_right','signal_end_right_bottom','signal_end_left_bottom','switch_left_up60M']
names.forEach(i=>console.log(i, spriteInfo(i)))
