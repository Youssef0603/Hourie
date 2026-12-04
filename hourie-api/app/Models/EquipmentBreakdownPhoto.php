<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable(['equipment_breakdown_id', 'uploaded_by_user_id', 'stage', 'disk', 'path', 'original_name', 'mime_type', 'size_bytes'])]
class EquipmentBreakdownPhoto extends Model {}
